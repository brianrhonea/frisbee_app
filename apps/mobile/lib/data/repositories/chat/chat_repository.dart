import 'dart:typed_data';

import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/team.dart';
import '../../../utils/result.dart';
import '../../../domain/models/mentions.dart';

abstract class ChatRepository {
  /// Rooms [uid] can see on [team], in order ([sortRooms]). Members who
  /// can manage chats see every room so they can manage access.
  Stream<List<ChatRoom>> watchRooms(Team team, String uid);

  /// The team's chat folders, in order ([sortFolders]).
  Stream<List<ChatFolder>> watchFolders(String teamId);

  /// Creates the folder when [ChatFolder.isNew], otherwise updates its name,
  /// position and default access. Returns the folder id.
  Future<Result<String>> saveFolder(
    String teamId,
    ChatFolder folder,
    String uid, {
    String? id,
  });

  /// Deletes the folder, moving its rooms (from [rooms]) out of it.
  Future<Result<void>> deleteFolder(
    String teamId,
    String folderId,
    List<ChatRoom> rooms,
  );

  /// Saves the positions of [folders], and the positions and folders of
  /// [rooms], in one write.
  Future<Result<void>> arrange(
    String teamId, {
    List<ChatFolder> folders,
    List<ChatRoom> rooms,
  });

  Stream<ChatRoom?> watchRoom(String teamId, String roomId);

  /// When [uid] last read each room: team id → room id → time. Private to
  /// them; compared with [ChatRoom.lastAt] for unread dots.
  Stream<Map<String, Map<String, DateTime>>> watchReads(String uid);

  /// [uid]'s @mentions in team rooms, from their notification feed (one per
  /// room, the newest; written by the notifications trigger). The Chats
  /// list says "Cam mentioned you: ..." until they read the room.
  Stream<List<ChatMention>> watchMentions(String uid);

  /// Marks [roomId] on [teamId] read by [uid] now.
  Future<Result<void>> markRead(String teamId, String roomId, String uid);

  /// Creates the room when [ChatRoom.isNew], otherwise updates its name and
  /// access. Returns the room id.
  Future<Result<String>> saveRoom(
    String teamId,
    ChatRoom room,
    String uid, {
    String? id,
  });

  /// Deletes the room, its messages and their attachments.
  Future<Result<void>> deleteRoom(String teamId, String roomId);

  /// Creates the General room if the team doesn't have one yet.
  Future<Result<void>> ensureGeneralRoom(String teamId, String uid);

  /// Adds the default voice channels and their folder to a team made
  /// before voice channels, unless it has its Voice Channels folder or
  /// any of them already.
  Future<Result<void>> ensureVoiceRooms(String teamId, String uid);

  /// The newest [limit] messages, oldest first.
  Stream<List<ChatMessage>> watchMessages(
    String teamId,
    String roomId, {
    required int limit,
  });

  /// Up to [limit] messages older than [before], oldest first: the page
  /// above what's loaded.
  Future<Result<List<ChatMessage>>> fetchOlderMessages(
    String teamId,
    String roomId, {
    required ChatMessage before,
    required int limit,
  });

  /// Uploads [attachments], then posts the message, stamping the room's
  /// [ChatRoom.lastAt] and marking it read for the author.
  Future<Result<void>> sendMessage(
    String teamId,
    String roomId, {
    required AppUser author,
    required String text,
    List<NewAttachment> attachments = const [],
    MessageReply? replyTo,
  });

  /// As [sendMessage], for a thread that shows the message at once: it's
  /// checked now, handed to the offline queue (saved on the device, sent
  /// in the background, in order) and its id returned straight away. An
  /// error means nothing was taken.
  Result<String> queueMessage(
    String teamId,
    String roomId, {
    required String text,
    List<NewAttachment> attachments = const [],
    MessageReply? replyTo,
  });

  /// Sets [uid]'s reaction to message [messageId]; null takes it away.
  Future<Result<void>> setReaction(
    String teamId,
    String roomId,
    String messageId,
    String uid,
    String? emoji,
  );

  /// Deletes the message and its attachments.
  Future<Result<void>> deleteMessage(
    String teamId,
    String roomId,
    ChatMessage message,
  );

  Future<Result<Uint8List>> downloadAttachment(ChatAttachment attachment);

  // Pins and event cards (redesign F2, F3) go through the API only.

  /// Whether pins and event cards can be written: this build talks to the
  /// API (`API_BASE_URL`).
  bool get canUseChatExtras;

  /// The room's pinned messages, newest pin first (at most [chatPinsMax]).
  /// A deleted message's pin goes with it.
  Stream<List<ChatMessage>> watchPins(String teamId, String roomId);

  /// Pins [messageId]. A room with [chatPinsMax] pins refuses
  /// (ApiException `failed_precondition`) unless [unpin] names one of
  /// them to take down in the same write.
  Future<Result<void>> pinMessage(
    String teamId,
    String roomId,
    String messageId, {
    String? unpin,
  });

  Future<Result<void>> unpinMessage(
    String teamId,
    String roomId,
    String messageId,
  );

  /// Posts team event [eventId] into the room as a card.
  Future<Result<void>> shareEvent(
    String teamId,
    String roomId,
    String eventId, {
    String? id,
  });

  // Polls (redesign F33), through the API too.

  /// Posts [poll] into the room as a card.
  Future<Result<void>> createPoll(
    String teamId,
    String roomId,
    NewChatPoll poll, {
    String? id,
  });

  /// Sets the user's whole choice on a poll (option indexes); empty takes
  /// their vote back.
  Future<Result<void>> votePoll(
    String teamId,
    String roomId,
    String messageId,
    List<int> options,
  );

  /// Closes a poll early (its author, or the room's chat managers).
  Future<Result<void>> closePoll(
    String teamId,
    String roomId,
    String messageId,
  );

  /// One message, live; null once it's deleted. A poll card listens to its
  /// own message: older pages of a thread aren't live.
  Stream<ChatMessage?> watchMessage(
    String teamId,
    String roomId,
    String messageId,
  );

  /// A URL to stream a video attachment from.
  Future<Result<String>> attachmentUrl(ChatAttachment attachment);
}
