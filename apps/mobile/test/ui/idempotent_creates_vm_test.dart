import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/meeting.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/ui/meetings/view_models/meeting_chat_viewmodel.dart';
import 'package:frisbee_app/ui/meetings/view_models/meeting_editor_viewmodel.dart';
import 'package:frisbee_app/ui/teams/view_models/team_post_comments_viewmodel.dart';
import 'package:frisbee_app/utils/result.dart';

import '../testing/fakes.dart';
import '../testing/meeting_fakes.dart';

const _coach = AppUser(uid: 'c', displayName: 'Casey');

/// A meeting repository whose first save writes the meeting and then loses
/// the answer.
class _LostAnswer extends FakeMeetingRepository {
  final seenIds = <String?>[];
  var _first = true;

  @override
  Future<Result<String>> saveMeeting(
    String teamId,
    TeamMeeting meeting,
    String uid, {
    String? id,
  }) async {
    seenIds.add(id);
    final r = await super.saveMeeting(teamId, meeting, uid, id: id);
    if (_first) {
      _first = false;
      return Result.error(Exception('Connection lost.'));
    }
    return r;
  }
}

void main() {
  late FakeTeamRepository teams;

  setUp(() {
    teams = FakeTeamRepository();
    teams.teams['t1'] = teamWith({'c': TeamRole.coach, 'o': TeamRole.owner});
  });

  MeetingEditorViewModel editor(FakeMeetingRepository meetings) =>
      MeetingEditorViewModel(
        teamId: 't1',
        meetingId: null,
        meetingRepository: meetings,
        teamRepository: teams,
        authRepository: FakeAuthRepository(user: _coach),
      );

  group('meeting editor', () {
    test('a second save after success updates the same meeting', () async {
      final meetings = FakeMeetingRepository();
      final vm = editor(meetings);
      addTearDown(vm.dispose);
      await pumpEventQueue();
      final draft = vm.initial.copyWith(title: 'Sync');
      await vm.save.execute(draft);
      await vm.save.execute(draft.copyWith(title: 'Sync 2'));
      expect(meetings.meetings, hasLength(1));
      expect(meetings.meetings.values.single.title, 'Sync 2');
    });

    test('editing a field after a lost response reuses the id', () async {
      final meetings = _LostAnswer();
      final vm = editor(meetings);
      addTearDown(vm.dispose);
      await pumpEventQueue();
      final draft = vm.initial.copyWith(title: 'Sync');
      await vm.save.execute(draft);
      expect(vm.save.error, isTrue);
      await vm.save.execute(draft.copyWith(title: 'Sync (moved)'));
      expect(meetings.seenIds.toSet(), hasLength(1));
      expect(meetings.seenIds.first, isNotNull);
      // The answer was lost, but the retry is the same create: one meeting.
      expect(meetings.meetings, hasLength(1));
    });
  });

  group('meeting chat', () {
    test('a double send gives one message', () async {
      final meetings = FakeMeetingRepository();
      final vm = MeetingChatViewModel(
        teamId: 't1',
        meetingId: 'm1',
        meetingRepository: meetings,
        canModerate: false,
        authRepository: FakeAuthRepository(user: _coach),
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      final first = vm.send.execute('hello');
      final second = vm.send.execute('hello');
      await Future.wait([first, second]);
      expect(meetings.messages['m1'], hasLength(1));
    });

    test('the same message is not sent twice, the next is new', () async {
      final meetings = FakeMeetingRepository();
      final vm = MeetingChatViewModel(
        teamId: 't1',
        meetingId: 'm1',
        meetingRepository: meetings,
        canModerate: false,
        authRepository: FakeAuthRepository(user: _coach),
        filePicker: FakeFilePickerService(),
      );
      addTearDown(vm.dispose);
      await pumpEventQueue();
      await vm.send.execute('one');
      await vm.send.execute('two');
      expect(meetings.messages['m1'], hasLength(2));
      expect(meetings.messages['m1']!.map((m) => m.id).toSet(), hasLength(2));
    });
  });

  group('team post comments', () {
    test('a retry after a failure carries the same id', () async {
      final posts = _RecordingPosts();
      final vm = TeamPostCommentsViewModel(
        teamId: 't1',
        postId: 'p1',
        uid: 'c',
        repository: posts,
        canModerate: false,
      );
      addTearDown(vm.dispose);
      await vm.add.execute('hi');
      expect(vm.add.error, isTrue);
      await vm.add.execute('hi (edited)');
      expect(vm.add.completed, isTrue);
      expect(posts.ids.toSet(), hasLength(1));
      expect(posts.comments['t1/p1'], hasLength(1));
      // The next comment is a new one.
      await vm.add.execute('another');
      expect(posts.ids.toSet(), hasLength(2));
    });
  });
}

class _RecordingPosts extends FakeTeamPostRepository {
  final ids = <String?>[];
  var _failed = false;

  @override
  Future<Result<void>> addComment(
    String teamId,
    String postId,
    String body, {
    String? id,
  }) async {
    ids.add(id);
    if (!_failed) {
      _failed = true;
      return Result.error(Exception('Connection lost.'));
    }
    return super.addComment(teamId, postId, body, id: id);
  }
}
