import { randomBytes } from "node:crypto";
import {
  addGroupMembersRequestSchema,
  answerRequestSchema,
  archiveRequestSchema,
  typingRequestSchema,
  isChatReaction,
  chatReactionRequestSchema,
  conversationReadReceiptsRequestSchema,
  createGroupRequestSchema,
  directConversationId,
  type GroupAddedResult,
  groupSizeMax,
  messagePreview,
  type OpenConversationResult,
  openConversationRequestSchema,
  receiptsOffMax,
  renameGroupRequestSchema,
  type SendChatMessageResult,
  sendChatMessageRequestSchema,
} from "@stall10/shared";
import type { Caller, UserLookup } from "../auth.js";
import type { AdultVisibility } from "../account/adult_visibility.js";
import { ApiError, parseBody } from "../errors.js";
import { deleteFilesUnder, filesOf, uploadedFiles } from "../hub/uploads.js";
import { docIdParam } from "../ids.js";
import type { MediaStorage } from "../media/storage.js";
import { authorOf, checkNotMuted } from "../posts/author.js";
import { type Data, type DocStore, deleteField, serverTime, type Tx } from "../store.js";
import { clip, mapOf, strings } from "../teams/access.js";
import { blockedBetween, blockedMessage, checkNotBlocked } from "../moderation/service.js";

const p = {
  conv: (id: string) => `conversations/${id}`,
  message: (id: string, m: string) => `conversations/${id}/messages/${m}`,
  reads: (uid: string, id: string) => `users/${uid}/dmReads/${id}`,
  user: (uid: string) => `users/${uid}`,
  profile: (uid: string) => `profiles/${uid}`,
  block: (owner: string, other: string) => `users/${owner}/blocks/${other}`,
  follow: (follower: string, followed: string) => `users/${follower}/follows/user_${followed}`,
};

const groupId = /^g-[A-Za-z0-9]+$/;
const isGroupId = (id: string) => groupId.test(id);
const noConversation = () => new ApiError("not_found", "This conversation doesn't exist.");
const noMessage = () => new ApiError("not_found", "This message was deleted.");

/** A conversation id from the URL: a group's `g-…`, or two different uids joined by "_", sorted. */
function convIdParam(v: unknown): string {
  const id = docIdParam(v);
  if (isGroupId(id)) return id;
  const parts = id.split("_");
  if (parts.length !== 2 || !parts[0] || !parts[1] || parts[0] >= parts[1]) throw noConversation();
  return id;
}

/** inConversation(): in a group's participants, or one of a direct conversation's two uids. */
function inConversation(id: string, conv: Data | null, uid: string): boolean {
  if (isGroupId(id)) return !!conv && strings(conv.participants).includes(uid);
  return id.split("_").includes(uid);
}

/** awaitingMe(): a request still waiting on [uid]. */
const awaiting = (conv: Data, uid: string) => (conv.status ?? "accepted") === "request" && conv.requestedOf === uid;

/**
 * A request [uid] hasn't answered, or declined: nothing they do in it may
 * show the sender, who is never told a request was declined.
 */
const unanswered = (conv: Data, uid: string) => conv.requestedOf === uid && (conv.status === "request" || conv.status === "declined");

/**
 * Whether conversations/{id}.deliveredAt[uid] is behind: there's a newest
 * message, someone else sent it, it's later than [uid]'s entry (or they have
 * none), and it isn't a request they left or declined. Only then is the entry written:
 * refreshing a current one would show when they last opened it.
 */
function undelivered(conv: Data, uid: string): boolean {
  const last = conv.lastMessageAt;
  if (!(last instanceof Date) || conv.lastSenderId === uid || unanswered(conv, uid)) return false;
  const at = mapOf(conv.deliveredAt)[uid];
  return !(at instanceof Date && at >= last);
}

/**
 * Whether [uid]'s reads of [id] are shared (conversations/{id}.readAt): a
 * group's always are (every `g-` id, tournament chats too); a direct one's
 * unless they turned receipts off for their account or for this conversation.
 */
async function sharesReads(tx: Tx, id: string, uid: string): Promise<boolean> {
  if (isGroupId(id)) return true;
  const user = await tx.get(p.user(uid));
  return user?.readReceipts !== false && mapOf(user?.receiptsOff)[id] !== true;
}

/**
 * Whether [uid] and the other person in a direct conversation blocked each
 * other, either way (a block writes both people's documents). Nothing shared
 * is written then. Group and tournament chats are never blocked.
 */
async function blockedInDirect(tx: Tx, id: string, uid: string): Promise<boolean> {
  if (isGroupId(id)) return false;
  const other = id.split("_").find((u) => u !== uid);
  return !!other && (await tx.get(p.block(uid, other))) !== null;
}

const without = (m: unknown, key: string): Data => {
  const out = { ...mapOf(m) };
  delete out[key];
  return out;
};

const nameOf = (profile: Data | null) => clip(typeof profile?.name === "string" && profile.name ? profile.name : "Player", 80);

/** Unset means everyone; a value that isn't one of the four is treated as the strictest ("nobody"), never as open. */
const policyOf = (user: Data | null) => {
  const v = user?.messagePolicy;
  if (v === undefined || v === null) return "everyone";
  return v === "everyone" || v === "followers" || v === "following" ? v : "nobody";
};

/**
 * Direct and group conversations from the website. The Admin SDK skips
 * firestore.rules, so each method checks what the conversations rules
 * check: who may start a conversation (their message policy and who
 * follows whom), who's in it, who may add or remove people, and that
 * whoever a request waits on neither posts nor sends read receipts until
 * they accept it.
 */
export class ConversationService {
  constructor(
    private readonly store: DocStore,
    private readonly users: UserLookup,
    private readonly media: MediaStorage | undefined,
    private readonly now: () => number = Date.now,
    /** D-1317: no direct messages to accounts without `ageOk` when enforcing. */
    private readonly adults?: AdultVisibility,
  ) {}

  /**
   * A recipient the rules would refuse (no server-set `adult` marker on their
   * profile, whatever ACCOUNT_GATE_MODE says) or D-1317 hides (enforce mode):
   * answered exactly as a "nobody" message policy.
   */
  private async refuseHidden(uid: string) {
    const profile = await this.store.get(p.profile(uid));
    if (profile?.adult !== true || (await this.adults?.isHidden(uid))) {
      throw new ApiError("permission_denied", `${nameOf(profile)} doesn't take messages from you.`);
    }
  }

  private async name(caller: Caller) {
    return (await authorOf(this.store, this.users, caller)).name;
  }

  /** A conversation the caller is in, or a 404 (outsiders learn nothing). */
  private async mine(caller: Caller, rawId: unknown): Promise<{ id: string; conv: Data }> {
    const id = convIdParam(rawId);
    const conv = await this.store.get(p.conv(id));
    if (!conv || !inConversation(id, conv, caller.uid)) throw noConversation();
    return { id, conv };
  }

  /** `POST /v1/conversations`: allowedStart() decides between their inbox, a request, or not at all. */
  async open(caller: Caller, body: unknown): Promise<OpenConversationResult> {
    const other = docIdParam(parseBody(openConversationRequestSchema, body).with);
    if (other === caller.uid) throw new ApiError("invalid_argument", "You can't message yourself.");
    const id = directConversationId(caller.uid, other);
    const existing = await this.store.get(p.conv(id));
    if (existing) return { id, status: (existing.status as OpenConversationResult["status"]) ?? "accepted" };
    await checkNotBlocked(this.store, caller.uid, other);
    const [profile, user, theyFollowMe, iFollowThem] = await Promise.all([
      this.store.get(p.profile(other)),
      this.store.get(p.user(other)),
      this.store.get(p.follow(other, caller.uid)),
      this.store.get(p.follow(caller.uid, other)),
    ]);
    if (!profile) throw new ApiError("not_found", "That player doesn't exist.");
    const policy = policyOf(user);
    const status: "accepted" | "request" | null =
      policy !== "nobody" && theyFollowMe
        ? "accepted"
        : policy === "everyone" || (policy === "followers" && iFollowThem)
          ? "request"
          : null;
    const theirName = nameOf(profile);
    // D-1317: a hidden account answers exactly as one that takes no messages
    // (same code and text), checked after the profile and policy so the
    // refusal can't tell a stranger which it was.
    if (!status || profile.adult !== true || (await this.adults?.isHidden(other))) {
      throw new ApiError("permission_denied", `${theirName} doesn't take messages from you.`);
    }
    await checkNotMuted(this.store, caller.uid, this.now());
    const me = await this.name(caller);
    return this.store.transact(async (tx) => {
      const now = await tx.get(p.conv(id));
      if (now) return { id, status: (now.status as OpenConversationResult["status"]) ?? "accepted" };
      tx.create(p.conv(id), {
        participants: id.split("_"),
        names: { [caller.uid]: me, [other]: theirName },
        lastMessage: "",
        lastMessageAt: null,
        lastSenderId: "",
        readAt: {},
        createdAt: serverTime,
        status,
        ...(status === "request" && { requestedOf: other }),
      });
      return { id, status };
    });
  }

  /** `POST /v1/conversations/groups`: a group that starts with just its creator, then each member in turn. */
  async createGroup(caller: Caller, body: unknown): Promise<GroupAddedResult> {
    const req = parseBody(createGroupRequestSchema, body);
    await checkNotMuted(this.store, caller.uid, this.now());
    const id = req.id ?? `g-${randomBytes(15).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 20) || "x"}`;
    const me = await this.name(caller);
    // Who may be added is decided first; the group and its members are then
    // one write, so a replay (same id) is a plain 409 and a failure leaves no
    // group without its members for a retry to trip over.
    const notAdded: string[] = [];
    const added: { uid: string; name: string }[] = [];
    for (const raw of [...new Set(req.members)]) {
      const uid = docIdParam(raw);
      const check = await this.canAdd(caller, uid);
      if (!check.ok || (await this.blockedWithAny(uid, added.map((a) => a.uid)))) notAdded.push(check.name);
      else if (added.length + 1 >= groupSizeMax) notAdded.push(check.name);
      else added.push({ uid, name: check.name });
    }
    await this.store.transact(async (tx) => {
      tx.create(p.conv(id), {
        kind: "group",
        name: req.name,
        createdBy: caller.uid,
        participants: [caller.uid, ...added.map((a) => a.uid)],
        names: { [caller.uid]: me, ...Object.fromEntries(added.map((a) => [a.uid, a.name])) },
        lastMessage: "",
        lastMessageAt: null,
        lastSenderId: "",
        readAt: {},
        createdAt: serverTime,
      });
    });
    return { id, notAdded };
  }

  /** addsMember() for one person: their name, and whether the caller may add them. */
  private async canAdd(caller: Caller, uid: string): Promise<{ ok: boolean; name: string }> {
    const [profile, user, follows] = await Promise.all([
      this.store.get(p.profile(uid)),
      this.store.get(p.user(uid)),
      this.store.get(p.follow(uid, caller.uid)),
    ]);
    const name = nameOf(profile);
    // `adult` is the rules' test too (adultProfile), so it holds in every gate mode.
    const ok = !(!profile || profile.adult !== true || !follows || policyOf(user) === "nobody" || (await blockedBetween(this.store, caller.uid, uid)) || (await this.adults?.isHidden(uid)));
    return { ok, name };
  }

  /** Whether [uid] blocked, or is blocked by, any of [others]: two members who blocked each other must not share a group. */
  private async blockedWithAny(uid: string, others: string[]): Promise<boolean> {
    for (const other of others) if (await blockedBetween(this.store, uid, other)) return true;
    return false;
  }

  /** `POST /v1/conversations/:id/members`. */
  async addMembers(caller: Caller, rawId: unknown, body: unknown): Promise<GroupAddedResult> {
    const { id, conv } = await this.mine(caller, rawId);
    if (conv.kind !== "group") throw new ApiError("failed_precondition", "Only group conversations take more people.");
    return { id, notAdded: await this.addEach(caller, id, parseBody(addGroupMembersRequestSchema, body).members) };
  }

  /** addsMember(): one at a time, at the end, each following the adder and taking messages. */
  private async addEach(caller: Caller, id: string, members: string[]): Promise<string[]> {
    const notAdded: string[] = [];
    for (const raw of [...new Set(members)]) {
      const uid = docIdParam(raw);
      const { ok, name } = await this.canAdd(caller, uid);
      // Also refused when they and anyone already in the group blocked each other, not just the adder and them.
      if (!ok || (await this.blockedWithAny(uid, strings((await this.store.get(p.conv(id)))?.participants)))) {
        notAdded.push(name);
        continue;
      }
      const added = await this.store.transact(async (tx) => {
        const conv = await tx.get(p.conv(id));
        const now = strings(conv?.participants);
        if (!conv || !now.includes(caller.uid)) throw noConversation();
        if (now.includes(uid)) return true;
        if (now.length >= groupSizeMax) return false;
        tx.update(p.conv(id), { participants: [...now, uid], names: { ...mapOf(conv.names), [uid]: name } });
        return true;
      });
      if (!added) notAdded.push(name);
    }
    return notAdded;
  }

  /** `DELETE /v1/conversations/:id/members/:uid`: leave, or (its creator) take someone out. */
  async removeMember(caller: Caller, rawId: unknown, rawUid: unknown): Promise<void> {
    const target = docIdParam(rawUid);
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      const conv = await tx.get(p.conv(id));
      if (!conv || !inConversation(id, conv, caller.uid)) throw noConversation();
      if (conv.kind !== "group") throw new ApiError("failed_precondition", "Only group conversations have members to remove.");
      if (target !== caller.uid && conv.createdBy !== caller.uid) {
        throw new ApiError("permission_denied", "Only whoever started the group takes people out.");
      }
      const now = strings(conv.participants);
      if (!now.includes(target)) return;
      tx.update(p.conv(id), { participants: now.filter((u) => u !== target) });
    });
  }

  /** `PATCH /v1/conversations/:id`: anyone in a group renames it. */
  async rename(caller: Caller, rawId: unknown, body: unknown): Promise<void> {
    const { name } = parseBody(renameGroupRequestSchema, body);
    const { id, conv } = await this.mine(caller, rawId);
    if (conv.kind !== "group") throw new ApiError("failed_precondition", "Only group conversations have a name.");
    await this.store.transact(async (tx) => {
      const now = await tx.get(p.conv(id));
      if (!now || !inConversation(id, now, caller.uid)) throw noConversation();
      tx.update(p.conv(id), { name });
    });
  }

  /** `POST /v1/conversations/:id/messages`: the message and the inbox preview, together. */
  async send(caller: Caller, rawId: unknown, body: unknown): Promise<SendChatMessageResult> {
    const req = parseBody(sendChatMessageRequestSchema, body);
    const { id, conv } = await this.mine(caller, rawId);
    if (awaiting(conv, caller.uid)) throw new ApiError("failed_precondition", "Accept the request to reply.");
    await checkNotMuted(this.store, caller.uid, this.now());
    if (!isGroupId(id)) {
      const other = id.split("_").find((u) => u !== caller.uid);
      if (other) await checkNotBlocked(this.store, caller.uid, other);
      if (other) await this.refuseHidden(other);
    }
    const messageId = req.id ?? this.store.newId(`conversations/${id}/messages`);
    const attachments = await uploadedFiles(this.store, caller, req.uploadIds, {
      purpose: "chat",
      targetId: `conversations/${id}`,
      itemId: messageId,
    });
    const text = req.text.trim();
    if (!text && attachments.length === 0) throw new ApiError("invalid_argument", "Write a message or attach a file.");
    let replyTo: Data | null = null;
    if (req.replyTo) {
      const quoted = await this.store.get(p.message(id, docIdParam(req.replyTo)));
      if (!quoted) throw new ApiError("not_found", "The message you're answering was deleted.");
      replyTo = {
        id: req.replyTo,
        authorId: clip(String(quoted.authorId ?? ""), 128),
        authorName: clip(String(quoted.authorName ?? ""), 80),
        text: clip(String(quoted.text ?? ""), 200),
      };
    }
    const me = await this.name(caller);
    const preview = clip(
      messagePreview(text, attachments.length, {
        image: attachments.length > 0 && attachments.every((a) => a.contentType.startsWith("image/")),
        video: attachments.length > 0 && attachments.every((a) => a.contentType.startsWith("video/")),
      }),
      200,
    );
    await this.store.transact(async (tx) => {
      const [now, existing, share, blocked] = await Promise.all([
        tx.get(p.conv(id)),
        tx.get(p.message(id, messageId)),
        sharesReads(tx, id, caller.uid),
        blockedInDirect(tx, id, caller.uid),
      ]);
      if (!now || !inConversation(id, now, caller.uid)) throw noConversation();
      if (awaiting(now, caller.uid)) throw new ApiError("failed_precondition", "Accept the request to reply.");
      // A block that landed since the check above.
      if (blocked) throw new ApiError("permission_denied", blockedMessage);
      if (existing) throw new ApiError("already_exists", "That message was already sent.");
      tx.create(p.message(id, messageId), {
        authorId: caller.uid,
        authorName: me,
        text,
        attachments,
        createdAt: serverTime,
        ...(replyTo && { replyTo }),
      });
      // A merge writes only the sender's own entry in each of the three maps.
      tx.merge(p.conv(id), {
        lastMessage: preview,
        lastMessageAt: serverTime,
        lastSenderId: caller.uid,
        deliveredAt: { [caller.uid]: serverTime },
        // Only when a read of theirs would be shared: a reply mustn't say they read.
        ...(share && { readAt: { [caller.uid]: serverTime } }),
        names: { [caller.uid]: me },
      });
    });
    return { id: messageId };
  }

  /** reactsOnlyAsMe(): anyone in the conversation sets or clears their own emoji. */
  async react(caller: Caller, rawId: unknown, rawMessage: unknown, body: unknown): Promise<void> {
    const { emoji } = parseBody(chatReactionRequestSchema, body);
    if (emoji !== null && !isChatReaction(emoji)) {
      throw new ApiError("invalid_argument", "Pick one emoji.");
    }
    const messageId = docIdParam(rawMessage);
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      const [conv, message, blocked] = await Promise.all([tx.get(p.conv(id)), tx.get(p.message(id, messageId)), blockedInDirect(tx, id, caller.uid)]);
      if (!conv || !inConversation(id, conv, caller.uid)) throw noConversation();
      if (!message) throw noMessage();
      // Clearing one is always allowed.
      if (emoji && blocked) throw new ApiError("permission_denied", blockedMessage);
      if (emoji && unanswered(conv, caller.uid)) throw new ApiError("failed_precondition", "Accept the request to react.");
      const reactions = emoji ? { ...mapOf(message.reactions), [caller.uid]: emoji } : without(message.reactions, caller.uid);
      tx.update(p.message(id, messageId), { reactions });
    });
  }

  /** Authors delete their own messages. */
  async deleteMessage(caller: Caller, rawId: unknown, rawMessage: unknown): Promise<void> {
    const messageId = docIdParam(rawMessage);
    const { id } = await this.mine(caller, rawId);
    const message = await this.store.transact(async (tx) => {
      const message = await tx.get(p.message(id, messageId));
      if (!message) return null;
      if (message.authorId !== caller.uid) throw new ApiError("permission_denied", "You can only delete your own messages.");
      tx.delete(p.message(id, messageId));
      return message;
    });
    if (message) await deleteFilesUnder(this.media, `conversations/${id}/${caller.uid}/${messageId}`, filesOf(message.attachments));
  }

  /**
   * `POST /v1/conversations/:id/received`: the caller's app or website has the
   * newest message. Writes their deliveredAt only when it's behind, and
   * never in a direct conversation where either blocked the other.
   */
  async received(caller: Caller, rawId: unknown): Promise<void> {
    const { id, conv } = await this.mine(caller, rawId);
    // Most repeats find nothing to do: no transaction for those.
    if (!undelivered(conv, caller.uid)) return;
    await this.store.transact(async (tx) => {
      const [now, blocked] = await Promise.all([tx.get(p.conv(id)), blockedInDirect(tx, id, caller.uid)]);
      if (!now || !inConversation(id, now, caller.uid)) throw noConversation();
      if (!blocked && undelivered(now, caller.uid)) tx.merge(p.conv(id), { deliveredAt: { [caller.uid]: serverTime } });
    });
  }

  /**
   * `POST /v1/conversations/:id/read`: their own read time always; the shared
   * receipt when sharesReads() says so; and deliveredAt if it's behind.
   * Nothing shared from a request they haven't accepted, or a direct
   * conversation where either blocked the other.
   */
  async markRead(caller: Caller, rawId: unknown): Promise<void> {
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      const [conv, share, blocked] = await Promise.all([
        tx.get(p.conv(id)),
        sharesReads(tx, id, caller.uid),
        blockedInDirect(tx, id, caller.uid),
      ]);
      if (!conv || !inConversation(id, conv, caller.uid)) throw noConversation();
      tx.merge(p.reads(caller.uid, id), { readAt: serverTime });
      if (blocked || unanswered(conv, caller.uid)) return;
      const shared: Data = {
        ...(share && { readAt: { [caller.uid]: serverTime } }),
        ...(undelivered(conv, caller.uid) && { deliveredAt: { [caller.uid]: serverTime } }),
      };
      if (Object.keys(shared).length) tx.merge(p.conv(id), shared);
    });
  }

  /**
   * `PUT /v1/conversations/:id/read-receipts`: the caller's setting for one
   * direct conversation, kept on their own user doc (users/{uid}.receiptsOff).
   */
  async setReadReceipts(caller: Caller, rawId: unknown, body: unknown): Promise<void> {
    const { on } = parseBody(conversationReadReceiptsRequestSchema, body);
    if (isGroupId(convIdParam(rawId))) throw new ApiError("invalid_argument", "Group chats always send read receipts.");
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      const off = mapOf((await tx.get(p.user(caller.uid)))?.receiptsOff);
      if ((off[id] === true) === !on) return;
      // A merge can't drop a key, so turning on replaces the whole map.
      if (on) return tx.update(p.user(caller.uid), { receiptsOff: without(off, id) });
      if (Object.keys(off).length >= receiptsOffMax) {
        throw new ApiError("failed_precondition", "Read receipts are off in too many conversations. Turn some back on first.");
      }
      tx.merge(p.user(caller.uid), { receiptsOff: { [id]: true } });
    });
  }

  /** `PUT /v1/conversations/:id/request`: whoever a request waits on accepts or declines it. */
  async answer(caller: Caller, rawId: unknown, body: unknown): Promise<void> {
    const { accept } = parseBody(answerRequestSchema, body);
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      const [conv, blocked] = await Promise.all([tx.get(p.conv(id)), blockedInDirect(tx, id, caller.uid)]);
      if (!conv || !inConversation(id, conv, caller.uid)) throw noConversation();
      if (!awaiting(conv, caller.uid)) throw new ApiError("failed_precondition", "There's no request waiting on you here.");
      if (accept && blocked) throw new ApiError("permission_denied", blockedMessage);
      tx.update(p.conv(id), { status: accept ? "accepted" : "declined" });
      // Declining also clears it for them, so nothing lingers.
      if (!accept) tx.merge(p.reads(caller.uid, id), { clearedAt: serverTime });
    });
  }

  /**
   * `PUT /v1/conversations/:id/typing`: marks or clears the caller's typing
   * (the typing rule). Across a block, or in a request they haven't accepted,
   * nothing is marked and the answer is the same.
   */
  async setTyping(caller: Caller, rawId: unknown, body: unknown): Promise<void> {
    const { typing } = parseBody(typingRequestSchema, body);
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      const [conv, blocked] = await Promise.all([tx.get(p.conv(id)), blockedInDirect(tx, id, caller.uid)]);
      if (typing && (!conv || blocked || unanswered(conv, caller.uid))) return;
      if (typing) tx.set(`conversations/${id}/typing/${caller.uid}`, { at: serverTime });
      else tx.delete(`conversations/${id}/typing/${caller.uid}`);
    });
  }

  /** `PUT /v1/conversations/:id/archive`. */
  async archive(caller: Caller, rawId: unknown, body: unknown): Promise<void> {
    const { archived } = parseBody(archiveRequestSchema, body);
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      tx.merge(p.reads(caller.uid, id), { archivedAt: archived ? serverTime : deleteField });
    });
  }

  /** `POST /v1/conversations/:id/clear`: hides what's there so far, for them only. */
  async clear(caller: Caller, rawId: unknown): Promise<void> {
    const { id } = await this.mine(caller, rawId);
    await this.store.transact(async (tx) => {
      tx.merge(p.reads(caller.uid, id), { clearedAt: serverTime, archivedAt: deleteField });
    });
  }
}
