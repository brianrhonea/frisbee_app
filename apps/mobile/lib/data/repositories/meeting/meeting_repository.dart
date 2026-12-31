import '../../../domain/models/app_user.dart';
import '../../../domain/models/chat.dart';
import '../../../domain/models/meeting.dart';
import '../../../domain/models/meeting_playback.dart';
import '../../../domain/models/team.dart';
import '../../../utils/result.dart';

/// Team meetings: the schedule entry, RSVPs, join requests and the
/// meeting's chat. The call itself goes through `MeetingCall`.
abstract class MeetingRepository {
  /// Meetings [uid] can see on [team], soonest first. Admins see them all.
  Stream<List<TeamMeeting>> watchMeetings(Team team, String uid);

  /// Emits null if the meeting is deleted.
  Stream<TeamMeeting?> watchMeeting(String teamId, String meetingId);

  /// Creates the meeting when [TeamMeeting.isNew], otherwise updates its
  /// details, leaving RSVPs and status intact. Returns the meeting id. A new
  /// meeting gets [id] when it's given (one id per create), so a replay of
  /// its own create changes nothing.
  Future<Result<String>> saveMeeting(
    String teamId,
    TeamMeeting meeting,
    String uid, {
    String? id,
  });

  /// Deletes the meeting, its chat and its join requests.
  Future<Result<void>> deleteMeeting(String teamId, String meetingId);

  /// Sets [uid]'s answer, or clears it (and its note) when [answer] is
  /// null.
  Future<Result<void>> setRsvp(
    String teamId,
    String meetingId,
    String uid,
    MeetingRsvp? answer,
  );

  /// Sets [uid]'s note on their answer, or removes it when [note] is
  /// empty. [note] is already cleaned (`cleanRsvpNote`); [uid] must have
  /// answered.
  Future<Result<void>> setRsvpNote(
    String teamId,
    String meetingId,
    String uid,
    String note,
  );

  /// Opens the meeting so invitees can join. Admins only.
  Future<Result<void>> startMeeting(
    String teamId,
    String meetingId,
    String uid,
  );

  /// Closes the meeting for everyone. Admins only.
  Future<Result<void>> endMeeting(String teamId, String meetingId);

  /// Join requests, oldest first. Admins only.
  Stream<List<JoinRequest>> watchJoinRequests(String teamId, String meetingId);

  /// [uid]'s own join request; null until they ask.
  Stream<JoinRequest?> watchMyJoinRequest(
    String teamId,
    String meetingId,
    String uid,
  );

  /// Asks an admin to let [user] in, or asks again after being turned away.
  Future<Result<void>> requestToJoin(
    String teamId,
    String meetingId,
    AppUser user,
  );

  Future<Result<void>> cancelJoinRequest(
    String teamId,
    String meetingId,
    String uid,
  );

  /// Lets [uid] in, or turns them away. Admins only.
  Future<Result<void>> decideJoinRequest(
    String teamId,
    String meetingId,
    String uid, {
    required bool admit,
    required String adminUid,
  });

  /// The newest [limit] chat messages, oldest first.
  Stream<List<ChatMessage>> watchMessages(
    String teamId,
    String meetingId, {
    required int limit,
  });

  /// Up to [limit] messages older than [before], oldest first: the page
  /// above what's loaded.
  Future<Result<List<ChatMessage>>> fetchOlderMessages(
    String teamId,
    String meetingId, {
    required ChatMessage before,
    required int limit,
  });

  /// Posts a text message to the meeting chat. [id] is this send's one id:
  /// the same id again (a retry, a double tap) is the same message.
  Future<Result<void>> sendMessage(
    String teamId,
    String meetingId, {
    required AppUser author,
    required String text,
    String? id,
  });

  Future<Result<void>> deleteMessage(
    String teamId,
    String meetingId,
    String messageId,
  );

  /// The video being watched together in the meeting; null when none.
  /// People in the call only.
  Stream<MeetingPlayback?> watchPlayback(String teamId, String meetingId);

  /// Starts, changes or takes over watch together. Admins only, while the
  /// meeting is live.
  Future<Result<void>> setPlayback(
    String teamId,
    String meetingId,
    MeetingPlayback playback,
  );

  /// Ends watch together for everyone. Admins only.
  Future<Result<void>> stopPlayback(String teamId, String meetingId);

  /// A token to connect to the meeting's call. Fails unless the meeting is
  /// live and [teamId]'s rules let the signed-in user in.
  Future<Result<MeetingAccess>> joinToken(String teamId, String meetingId);
}
