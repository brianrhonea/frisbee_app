import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

// Run with `npm run test:rules` (starts the Firestore and Storage
// emulators; needs Java). Storage rules read rooms from Firestore.

let env: RulesTestEnvironment;

const TEAM = "team1";
const OWNER = "owner";
const COACH = "coach";
const CAPTAIN = "captain";
const PLAYER = "player";
const GUEST = "guest";
const OUTSIDER = "outsider";

// A complete account (the account gate: verified email, ageOk, terms): the API sets the
// claims; account_gate.rules.test.ts covers the incomplete ones.
const COMPLETE = { email_verified: true, ageOk: true, terms: 1 };
const storage = (uid: string) => env.authenticatedContext(uid, COMPLETE).storage();
const file = (uid: string, author: string, room = "r1") =>
  storage(uid).ref(`teams/${TEAM}/chats/${room}/${author}/m1/0-photo.png`);
const bytes = (n: number) => new Uint8Array(n);
// A conversation document, as the API/rules create them (DM attachments need it).
const seedConversation = (id: string, data: Record<string, unknown>) =>
  env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "conversations", id), data));
const seedBlock = (a: string, b: string) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    // The API writes both sides.
    await setDoc(doc(ctx.firestore(), "users", a, "blocks", b), { blockedAt: 1 });
    await setDoc(doc(ctx.firestore(), "users", b, "blocks", a), { blockedAt: 1 });
  });
// meta/flags.videoUploads (docs/specifications/contracts/meta-flags.md).
const setVideoUploads = (on: boolean) =>
  env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "meta", "flags"), { videoUploads: on }));

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-frisbee",
    firestore: {
      rules: readFileSync(join(__dirname, "../../../firestore.rules"), "utf8"),
    },
    storage: {
      rules: readFileSync(join(__dirname, "../../../storage.rules"), "utf8"),
    },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    await setDoc(doc(fs, "teams", TEAM), {
      ownerId: OWNER,
      members: {
        [OWNER]: "owner",
        [COACH]: "coach",
        [CAPTAIN]: "captain",
        [PLAYER]: "player",
        [GUEST]: "player",
      },
      memberIds: [OWNER, COACH, CAPTAIN, PLAYER, GUEST],
    });
    // Captains write; coaches and GUEST (by name) read; players can't.
    await setDoc(doc(fs, "teams", TEAM, "chats", "r1"), {
      name: "Captains",
      readRoles: ["owner", "coach", "captain"],
      writeRoles: ["owner", "captain"],
      readUsers: [GUEST],
      writeUsers: [],
    });
    await ctx
      .storage()
      .ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/m1/0-photo.png`)
      .put(bytes(10), { contentType: "image/png" });
  });
});

describe("chat attachments", () => {
  it("room readers download; others cannot", async () => {
    for (const uid of [OWNER, COACH, CAPTAIN, GUEST]) {
      await assertSucceeds(file(uid, CAPTAIN).getMetadata());
    }
    await assertFails(file(PLAYER, CAPTAIN).getMetadata());
    await assertFails(file(OUTSIDER, CAPTAIN).getMetadata());
  });

  it("writers upload into their own folder", async () => {
    await assertSucceeds(file(OWNER, OWNER).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(file(CAPTAIN, OWNER).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(file(COACH, COACH).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(file(GUEST, GUEST).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(file(PLAYER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
  });

  it("authors update their own file's metadata; others cannot", async () => {
    await assertSucceeds(file(CAPTAIN, CAPTAIN).updateMetadata({ contentType: "image/jpeg" }));
    await assertFails(file(OWNER, CAPTAIN).updateMetadata({ contentType: "image/jpeg" }));
  });

  it("caps uploads at 10 MB", async () => {
    await assertSucceeds(
      storage(CAPTAIN)
        .ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/m2/0-ok.png`)
        .put(bytes(10 * 1024 * 1024), { contentType: "image/png" }).then(),
    );
    await assertFails(
      storage(CAPTAIN)
        .ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/m2/1-big.png`)
        .put(bytes(10 * 1024 * 1024 + 1), { contentType: "image/png" }).then(),
    );
  });

  it("lets videos be up to 100 MB", async () => {
    await setVideoUploads(true);
    const at = (name: string) => storage(CAPTAIN).ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/m3/${name}`);
    await assertSucceeds(at("0-clip.MP4").put(bytes(10 * 1024 * 1024 + 1), { contentType: "video/mp4" }).then());
    // Before the desktop SDK sets the type.
    await assertSucceeds(at("1-clip.mov").put(bytes(10 * 1024 * 1024 + 1), { contentType: "video/quicktime" }).then());
    await assertFails(at("2-clip.mp4").put(bytes(100 * 1024 * 1024 + 1), { contentType: "video/mp4" }).then());
    await assertFails(at("3-big.png").put(bytes(10 * 1024 * 1024 + 1), { contentType: "video/mp4" }).then());
    await assertFails(at("4-fake.mp4").put(bytes(10 * 1024 * 1024 + 1), { contentType: "application/zip" }).then());
    // Documents and unknown files go as their type or octet-stream; never a page or SVG (pentest P3).
    await assertSucceeds(at("5-plan.pdf").put(bytes(10), { contentType: "application/pdf" }).then());
    await assertSucceeds(at("6-notes.bin").put(bytes(10), { contentType: "application/octet-stream" }).then());
    await assertFails(at("7-page.html").put(bytes(10), { contentType: "text/html" }).then());
    await assertFails(at("8-logo.svg").put(bytes(10), { contentType: "image/svg+xml" }).then());
  });

  const restore = () =>
    env.withSecurityRulesDisabled((ctx) =>
      ctx
        .storage()
        .ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/m1/0-photo.png`)
        .put(bytes(10), { contentType: "image/png" }).then(),
    );

  it("authors, the owner and moderators who read the room delete", async () => {
    await assertFails(file(PLAYER, CAPTAIN).delete());
    await assertFails(file(GUEST, CAPTAIN).delete());
    await assertSucceeds(file(CAPTAIN, CAPTAIN).delete());
    await restore();
    // Coaches have every permission and can read the room.
    await assertSucceeds(file(COACH, CAPTAIN).delete());
    await restore();
    await assertSucceeds(file(OWNER, CAPTAIN).delete());
  });

  it("custom roles open rooms, and grant moderation", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      await setDoc(doc(fs, "teams", TEAM, "chats", "r1"), {
        name: "Handlers",
        readRoles: ["h"],
        writeRoles: ["h"],
        readUsers: [],
        writeUsers: [],
      });
      await updateDoc(doc(fs, "teams", TEAM), {
        memberRoles: { [PLAYER]: ["h"], [GUEST]: ["h"] },
        memberPerms: { [GUEST]: ["moderate"] },
      });
    });
    await assertSucceeds(file(PLAYER, CAPTAIN).getMetadata());
    await assertSucceeds(file(PLAYER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(file(PLAYER, CAPTAIN).delete());
    await assertSucceeds(file(GUEST, CAPTAIN).delete());
  });

  it("everyone means every member", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "teams", TEAM, "chats", "r1"), {
        name: "Open",
        readRoles: ["everyone"],
        writeRoles: [],
        readUsers: [],
        writeUsers: [],
      }),
    );
    await assertSucceeds(file(PLAYER, CAPTAIN).getMetadata());
    await assertFails(file(PLAYER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(file(OUTSIDER, CAPTAIN).getMetadata());
  });
});

describe("post photos", () => {
  const photo = (uid: string, post: string) =>
    storage(uid).ref(`teams/${TEAM}/posts/${post}/1/0-photo.png`);
  const seed = () =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      await setDoc(doc(fs, "teams", TEAM, "posts", "pub"), { public: true });
      await setDoc(doc(fs, "teams", TEAM, "posts", "priv"), { public: false });
      for (const post of ["pub", "priv"]) {
        await ctx
          .storage()
          .ref(`teams/${TEAM}/posts/${post}/1/0-photo.png`)
          .put(bytes(10), { contentType: "image/png" });
      }
    });

  it("public post photos are for anyone signed in; others for members", async () => {
    await seed();
    await assertSucceeds(photo(OUTSIDER, "pub").getMetadata());
    await assertSucceeds(photo(PLAYER, "priv").getMetadata());
    await assertFails(photo(OUTSIDER, "priv").getMetadata());
  });

  it("website visitors see public post photos, but not a private group's", async () => {
    await seed();
    const visitor = (post: string) =>
      env.unauthenticatedContext().storage().ref(`teams/${TEAM}/posts/${post}/1/0-photo.png`);
    await assertSucceeds(visitor("pub").getMetadata());
    await assertFails(visitor("priv").getMetadata());
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "teams", TEAM), { kind: "community", requiresApproval: true }),
    );
    await assertFails(visitor("pub").getMetadata());
  });

  it("website visitors don't see a team's public post photos while its public page is off", async () => {
    await seed();
    const visitor = () => env.unauthenticatedContext().storage().ref(`teams/${TEAM}/posts/pub/1/0-photo.png`);
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), "teams", TEAM), { publicPage: false }));
    await assertFails(visitor().getMetadata());
    await assertSucceeds(photo(PLAYER, "pub").getMetadata());
  });

  it("owners, coaches and captains upload photos; players cannot", async () => {
    for (const uid of [OWNER, COACH, CAPTAIN]) {
      await assertSucceeds(
        photo(uid, `new-${uid}`).put(bytes(10), { contentType: "image/png" }).then(),
      );
    }
    await assertFails(photo(PLAYER, "new").put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(photo(OUTSIDER, "new").put(bytes(10), { contentType: "image/png" }).then());
  });

  it("only photos up to 10 MB", async () => {
    await assertFails(photo(COACH, "new").put(bytes(10), { contentType: "application/pdf" }).then());
    await assertFails(
      photo(COACH, "new").put(bytes(10 * 1024 * 1024 + 1), { contentType: "image/png" }).then(),
    );
  });

  it("admins delete photos; players cannot", async () => {
    await seed();
    await assertFails(photo(PLAYER, "pub").delete());
    await assertSucceeds(photo(CAPTAIN, "pub").delete());
  });
});

describe("direct message attachments", () => {
  const CONV = `${OWNER}_${PLAYER}`;
  const dm = (uid: string, author: string) =>
    storage(uid).ref(`conversations/${CONV}/${author}/m1/0-photo.png`);
  const png = { contentType: "image/png" };
  beforeEach(() => seedConversation(CONV, { participants: [OWNER, PLAYER], status: "accepted" }));

  it("needs the conversation to exist", async () => {
    const ghost = `${OWNER}_${COACH}`;
    await assertFails(storage(OWNER).ref(`conversations/${ghost}/${OWNER}/m1/0-a.png`).put(bytes(10), png).then());
  });

  it("a participant of the id but not of the document can't upload", async () => {
    await seedConversation(CONV, { participants: [OWNER], status: "accepted" });
    await assertFails(dm(PLAYER, PLAYER).put(bytes(10), png).then());
    await assertSucceeds(dm(OWNER, OWNER).put(bytes(10), png).then());
  });

  it("a non-participant can't upload, whatever the folder", async () => {
    await assertFails(dm(OUTSIDER, OUTSIDER).put(bytes(10), png).then());
    await assertFails(dm(OUTSIDER, PLAYER).put(bytes(10), png).then());
  });

  it("neither side uploads once either has blocked the other, and can again after", async () => {
    await assertSucceeds(dm(PLAYER, PLAYER).put(bytes(10), png).then());
    await seedBlock(OWNER, PLAYER);
    await assertFails(dm(PLAYER, PLAYER).put(bytes(10), png).then());
    await assertFails(dm(OWNER, OWNER).put(bytes(10), png).then());
    await assertFails(
      storage(PLAYER).ref(`conversations/${CONV}/${PLAYER}/m9/0-b.png`).put(bytes(10), png).then(),
    );
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), "users", OWNER, "blocks", PLAYER));
      await deleteDoc(doc(ctx.firestore(), "users", PLAYER, "blocks", OWNER));
    });
    await assertSucceeds(dm(PLAYER, PLAYER).put(bytes(10), png).then());
  });

  it("a message request waiting on you can't be answered with files until accepted", async () => {
    await seedConversation(CONV, { participants: [OWNER, PLAYER], status: "request", requestedOf: PLAYER });
    await assertFails(dm(PLAYER, PLAYER).put(bytes(10), png).then());
    await assertSucceeds(dm(OWNER, OWNER).put(bytes(10), png).then());
    await seedConversation(CONV, { participants: [OWNER, PLAYER], status: "accepted" });
    await assertSucceeds(dm(PLAYER, PLAYER).put(bytes(10), png).then());
  });

  it("a block doesn't stop reading what is already there or deleting your own", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      ctx.storage().ref(`conversations/${CONV}/${PLAYER}/m1/0-photo.png`).put(bytes(10), png).then(),
    );
    await seedBlock(OWNER, PLAYER);
    await assertSucceeds(dm(OWNER, PLAYER).getMetadata());
    await assertSucceeds(dm(PLAYER, PLAYER).delete());
  });

  it("only the two participants read and upload, into their own folder", async () => {
    await assertSucceeds(dm(PLAYER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
    await assertSucceeds(dm(OWNER, PLAYER).getMetadata());
    await assertFails(dm(COACH, PLAYER).getMetadata());
    await assertFails(dm(OWNER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(dm(COACH, COACH).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(
      storage(OWNER)
        .ref(`conversations/${CONV}/${OWNER}/m2/0-big.png`)
        .put(bytes(10 * 1024 * 1024 + 1), { contentType: "image/png" })
        .then(),
    );
  });

  it("videos may be up to 100 MB", async () => {
    await setVideoUploads(true);
    const at = (name: string) => storage(PLAYER).ref(`conversations/${CONV}/${PLAYER}/m3/${name}`);
    await assertSucceeds(at("0-clip.mp4").put(bytes(10 * 1024 * 1024 + 1), { contentType: "video/mp4" }).then());
    await assertFails(at("1-clip.mp4").put(bytes(100 * 1024 * 1024 + 1), { contentType: "video/mp4" }).then());
  });

  it("authors delete their own", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      ctx.storage().ref(`conversations/${CONV}/${PLAYER}/m1/0-photo.png`).put(bytes(10), { contentType: "image/png" }).then(),
    );
    await assertFails(dm(OWNER, PLAYER).delete());
    await assertSucceeds(dm(PLAYER, PLAYER).delete());
  });
});

describe("group message attachments", () => {
  const GROUP = "g-abcDEF123";
  const file = (uid: string, author: string) => storage(uid).ref(`conversations/${GROUP}/${author}/m1/0-photo.png`);

  it("a group that doesn't exist takes no files", async () => {
    await assertFails(file(OWNER, OWNER).put(bytes(10), { contentType: "image/png" }).then());
  });

  it("only its current members read and upload", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "conversations", GROUP), { kind: "group", participants: [OWNER, PLAYER] }),
    );
    await assertSucceeds(file(PLAYER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
    await assertSucceeds(file(OWNER, PLAYER).getMetadata());
    await assertFails(file(COACH, PLAYER).getMetadata());
    await assertFails(file(COACH, COACH).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(file(OWNER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
  });
});

describe("profile pictures and headers", () => {
  const image = (uid: string, owner = uid) => storage(uid).ref(`users/${owner}/profile/header-1.jpg`);

  it("players upload their own images; anyone signed in sees them", async () => {
    await assertSucceeds(image(PLAYER).put(bytes(10), { contentType: "image/jpeg" }).then());
    await assertFails(image(OUTSIDER, PLAYER).put(bytes(10), { contentType: "image/jpeg" }).then());
    await assertFails(image(PLAYER).put(bytes(10), { contentType: "video/mp4" }).then());
    await assertFails(image(PLAYER).put(bytes(10 * 1024 * 1024 + 1), { contentType: "image/jpeg" }).then());
    // Pentest P3: no SVG, HTML or untyped files.
    await assertFails(image(PLAYER).put(bytes(10), { contentType: "image/svg+xml" }).then());
    await assertFails(image(PLAYER).put(bytes(10), { contentType: "text/html" }).then());
    await assertFails(image(PLAYER).put(bytes(10)).then());
    await assertSucceeds(image(PLAYER).put(bytes(10), { contentType: "image/heic" }).then());
    await assertSucceeds(image(OUTSIDER, PLAYER).getMetadata());
    await assertFails(image(OUTSIDER, PLAYER).delete());
    await assertSucceeds(image(PLAYER).delete());
  });
});

describe("user post photos", () => {
  const photo = (uid: string, owner = uid) => storage(uid).ref(`users/${owner}/posts/p1/1/0-photo.png`);

  it("authors upload into their own folder; anyone signed in sees them", async () => {
    await assertSucceeds(photo(PLAYER).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(photo(OUTSIDER, PLAYER).put(bytes(10), { contentType: "image/png" }).then());
    await assertFails(photo(PLAYER).put(bytes(10), { contentType: "application/pdf" }).then());
    await assertFails(photo(PLAYER).put(bytes(10 * 1024 * 1024 + 1), { contentType: "image/png" }).then());
    await assertSucceeds(photo(OUTSIDER, PLAYER).getMetadata());
    await assertFails(photo(OUTSIDER, PLAYER).delete());
    await assertSucceeds(photo(PLAYER).delete());
  });

  it("website visitors see them unless the author's profile is private", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "profiles", PLAYER), { name: "Pat" });
      await setDoc(doc(ctx.firestore(), "profiles", OWNER), { name: "Olive", private: true });
      for (const uid of [PLAYER, OWNER, COACH]) {
        await ctx.storage().ref(`users/${uid}/posts/p1/1/0-photo.png`).put(bytes(10), { contentType: "image/png" }).then();
      }
    });
    const visitor = (owner: string) =>
      env.unauthenticatedContext().storage().ref(`users/${owner}/posts/p1/1/0-photo.png`);
    await assertSucceeds(visitor(PLAYER).getMetadata());
    await assertFails(visitor(OWNER).getMetadata());
    // No profile: hidden.
    await assertFails(visitor(COACH).getMetadata());
  });

  it("a private profile's photos: the author and accepted followers only (S1)", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "profiles", OWNER), { name: "Olive", private: true });
      await setDoc(doc(ctx.firestore(), "users", COACH, "follows", `user_${OWNER}`), { key: `user_${OWNER}` });
      await ctx.storage().ref(`users/${OWNER}/posts/p1/1/0-photo.png`).put(bytes(10), { contentType: "image/png" }).then();
    });
    await assertSucceeds(photo(OWNER).getMetadata());
    await assertSucceeds(photo(COACH, OWNER).getMetadata());
    await assertFails(photo(OUTSIDER, OWNER).getMetadata());
  });
});

describe("native video upload flag (meta/flags.videoUploads)", () => {
  const DMCONV = `${OWNER}_${PLAYER}`;
  beforeEach(() => seedConversation(DMCONV, { participants: [OWNER, PLAYER], status: "accepted" }));
  const attempts = (uid: string) => [
    // team chat: by type, by name, small and large
    () => storage(CAPTAIN).ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/v1/0-a.mp4`).put(bytes(10), { contentType: "video/mp4" }).then(),
    () => storage(CAPTAIN).ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/v2/0-a.mov`).put(bytes(10), { contentType: "application/octet-stream" }).then(),
    () => storage(CAPTAIN).ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/v3/0-a.bin`).put(bytes(10), { contentType: "video/webm" }).then(),
    // direct messages
    () => storage(uid).ref(`conversations/${DMCONV}/${uid}/v4/0-a.mp4`).put(bytes(10), { contentType: "video/mp4" }).then(),
    // team film
    () => storage(OWNER).ref(`teams/${TEAM}/videos/vid1/a.mp4`).put(bytes(10), { contentType: "video/mp4" }).then(),
  ];

  it("refuses every kind of video while the flag is off, missing or not true", async () => {
    for (const state of ["missing", "false", "string"] as const) {
      await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), "meta", "flags")));
      if (state === "false") await setVideoUploads(false);
      if (state === "string")
        await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "meta", "flags"), { videoUploads: "true" }));
      for (const go of attempts(PLAYER)) await assertFails(go());
    }
  });

  it("allows them once the owner turns it on", async () => {
    await setVideoUploads(true);
    for (const go of attempts(PLAYER)) await assertSucceeds(go());
  });

  it("never blocks photos or documents", async () => {
    await setVideoUploads(false);
    await assertSucceeds(
      storage(CAPTAIN).ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/p1/0-a.png`).put(bytes(10), { contentType: "image/png" }).then(),
    );
    await assertSucceeds(
      storage(CAPTAIN).ref(`teams/${TEAM}/chats/r1/${CAPTAIN}/p2/0-a.pdf`).put(bytes(10), { contentType: "application/pdf" }).then(),
    );
  });

  it("can't be turned on from a client", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext(OWNER).firestore(), "meta", "flags"), { videoUploads: true }));
  });
});

describe("ready-made cover designs (covers/)", () => {
  const cover = (ctx: ReturnType<RulesTestEnvironment["unauthenticatedContext"]>, path = "covers/v1/beach.webp") =>
    ctx.storage().ref(path);
  const seedCover = (path = "covers/v1/beach.webp") =>
    env.withSecurityRulesDisabled((ctx) => ctx.storage().ref(path).put(bytes(10), { contentType: "image/webp" }).then());

  it("anyone, signed out too, can read them", async () => {
    await seedCover();
    await seedCover("covers/v1/beach.thumb.webp");
    await assertSucceeds(cover(env.unauthenticatedContext()).getMetadata());
    await assertSucceeds(cover(env.unauthenticatedContext(), "covers/v1/beach.thumb.webp").getMetadata());
    await assertSucceeds(cover(env.authenticatedContext(PLAYER, COMPLETE)).getMetadata());
  });

  it("nobody writes them from a client: signed out, signed in, a team owner", async () => {
    for (const ctx of [env.unauthenticatedContext(), env.authenticatedContext(PLAYER, COMPLETE), env.authenticatedContext(OWNER, COMPLETE)]) {
      await assertFails(cover(ctx, "covers/v1/new.webp").put(bytes(10), { contentType: "image/webp" }).then());
      await assertFails(cover(ctx, "covers/v2/new.webp").put(bytes(10), { contentType: "image/webp" }).then());
    }
  });

  it("nobody overwrites or deletes an existing one", async () => {
    await seedCover();
    for (const ctx of [env.unauthenticatedContext(), env.authenticatedContext(PLAYER, COMPLETE)]) {
      await assertFails(cover(ctx).put(bytes(10), { contentType: "image/webp" }).then());
      await assertFails(cover(ctx).delete());
    }
  });

  it("leaves every other path as it was: a profile folder is still not public", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      ctx.storage().ref(`users/${PLAYER}/profile/p.png`).put(bytes(10), { contentType: "image/png" }).then(),
    );
    await assertFails(env.unauthenticatedContext().storage().ref(`users/${PLAYER}/profile/p.png`).getMetadata());
    await assertFails(env.unauthenticatedContext().storage().ref("elsewhere/x.webp").getMetadata());
  });
});
