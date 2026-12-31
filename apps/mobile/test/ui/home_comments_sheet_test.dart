import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/draft/message_draft_repository.dart';
import 'package:frisbee_app/data/repositories/outbox/outbox_repository.dart';
import 'package:frisbee_app/data/services/connectivity_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/feed_item.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/post_comment.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/ui/teams/view_models/team_post_comments_viewmodel.dart';
import 'package:frisbee_app/ui/teams/widgets/team_post_comments_sheet.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/utils/result.dart';
import 'package:frisbee_app/ui/core/ui/comments_sheet.dart';
import 'package:frisbee_app/ui/home/view_models/home_viewmodel.dart';
import 'package:frisbee_app/ui/home/widgets/home_screen.dart';
import 'package:frisbee_app/ui/posts/widgets/comment_tile.dart';
import 'package:frisbee_app/ui/posts/widgets/post_widgets.dart'
    show UserPostCard;
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:frisbee_app/data/repositories/moderation/moderation_repository.dart';
import 'package:frisbee_app/domain/models/moderation.dart';

import '../testing/fakes.dart';
import '../testing/moderation_fakes.dart';
import '../testing/outbox_fakes.dart';
import '../testing/social_fakes.dart';
import '../ui_harness/harness.dart';

/// The Comment button and "N comments" on a Home card open the comments in
/// a sheet (counterpart on the web: the comments on the post's page).
void main() {
  const zed = AppUser(uid: 'zed', email: 'z@z.com', displayName: 'Zed');
  final now = DateTime(2026, 10, 28, 9);

  late FakeTeamRepository teams;
  late FakeTeamPostRepository teamPosts;
  late FakeUserPostRepository userPosts;
  late FakePostCommentRepository comments;
  late HomeViewModel vm;

  Future<void> pumpHome(
    WidgetTester tester, {
    bool withComments = true,
    GoldenTheme theme = GoldenTheme.light,
    double textScale = 1,
    bool team = false,
    FakePostCommentRepository Function(FakeUserPostRepository)? makeComments,
    OutboxRepository? outbox,
    MessageDraftRepository? drafts,
    FakeModerationRepository? moderation,
  }) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    teams = FakeTeamRepository();
    teamPosts = FakeTeamPostRepository();
    userPosts = FakeUserPostRepository();
    comments =
        makeComments?.call(userPosts) ??
        FakePostCommentRepository(posts: userPosts);
    userPosts.posts.add(
      UserPost(
        id: 'p1',
        authorId: 'sam',
        authorName: 'Sam',
        body: 'Practice moved to 6',
        createdAt: now.subtract(const Duration(hours: 1)),
      ),
    );
    if (team) {
      teams.teams['t1'] = Team(
        id: 't1',
        name: 'Northside Flyers',
        division: Division.mixed,
        level: CompetitionLevel.club,
        city: 'Denver',
        ownerId: 'u9',
        members: {'u9': TeamRole.owner, testUser.uid: TeamRole.player},
      );
      teamPosts.posts['t1'] = [
        TeamPost(
          id: 'tp1',
          title: 'Bring cleats',
          body: 'Wet fields.',
          authorName: 'Theo',
          createdAt: now.subtract(const Duration(hours: 2)),
        ),
      ];
    }
    vm = HomeViewModel(
      authRepository: FakeAuthRepository(user: testUser),
      teamRepository: teams,
      eventRepository: FakeEventRepository(),
      teamPostRepository: teamPosts,
      followRepository: FakeFollowRepository()
        ..follows[testUser.uid] = {
          FollowTarget.userKey('sam'): Follow(
            target: const FollowTarget.user('sam', 'Sam'),
            createdAt: DateTime(2026),
          ),
        },
      userPostRepository: userPosts,
      filePicker: FakeFilePickerService(),
      commentRepository: withComments ? comments : null,
      outboxRepository: outbox,
      draftRepository: drafts,
      clock: () => now,
    );
    addTearDown(vm.dispose);
    await tester.runAsync(pumpEventQueue);
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => HomeScreen(viewModel: vm),
        ),
        GoRoute(
          path: '/posts/:id',
          builder: (_, s) =>
              Scaffold(body: Text('POST PAGE ${s.pathParameters['id']}')),
        ),
      ],
    );
    addTearDown(router.dispose);
    Widget app = MaterialApp.router(
      routerConfig: router,
      theme: theme == GoldenTheme.dark ? AppTheme.dark : AppTheme.light,
      builder: (context, child) => MediaQuery.withClampedTextScaling(
        minScaleFactor: textScale,
        maxScaleFactor: textScale,
        child: child!,
      ),
    );
    if (moderation != null) {
      app = ChangeNotifierProvider<ModerationRepository>.value(
        value: moderation,
        child: app,
      );
    }
    await tester.pumpWidget(app);
    await tester.pump();
    await tester.pump();
  }

  Future<void> addCommentsTo(String postId, {int n = 1}) async {
    for (var i = 0; i < n; i++) {
      await comments.addComment(postId, 'From Zed $i', zed);
    }
  }

  Future<void> showPost(WidgetTester tester, String text) async {
    await tester.scrollUntilVisible(
      find.text(text),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pump();
  }

  Future<void> openFromButton(WidgetTester tester, {bool settle = true}) async {
    await showPost(tester, 'Practice moved to 6');
    final button = find.descendant(
      of: find.byKey(const Key('post-footer-actions')),
      matching: find.byIcon(Icons.chat_bubble_outline),
    );
    await tester.ensureVisible(button.first);
    await tester.tap(button.first);
    if (settle) await tester.pumpAndSettle();
  }

  Finder sheet() => find.byType(CommentsSheetFrame);
  Finder box() =>
      find.descendant(of: sheet(), matching: find.byType(TextField));

  Future<void> write(WidgetTester tester, String text) async {
    await tester.enterText(box(), text);
    await tester.pump();
  }

  Future<void> send(WidgetTester tester) async {
    await tester.tap(find.byTooltip('Post comment'));
    await tester.pump();
    await tester.pump();
    await tester.pump();
  }

  group('opening', () {
    testWidgets('the Comment button opens the sheet, not the post page', (
      tester,
    ) async {
      await pumpHome(tester);
      await openFromButton(tester);
      expect(sheet(), findsOneWidget);
      expect(find.text('Comments'), findsWidgets);
      expect(find.textContaining('POST PAGE'), findsNothing);
      expect(
        find.text('No comments yet. Start the conversation.'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('"N comments" opens it too, with the comments', (tester) async {
      await pumpHome(tester);
      await addCommentsTo('p1', n: 2);
      await tester.pump();
      await tester.pump();
      await showPost(tester, 'Practice moved to 6');
      await tester.tap(find.byKey(const Key('post-footer-comments-tap')));
      await tester.pumpAndSettle();
      expect(sheet(), findsOneWidget);
      expect(find.text('From Zed 0'), findsOneWidget);
      expect(find.text('From Zed 1'), findsOneWidget);
      expect(find.textContaining('POST PAGE'), findsNothing);
    });

    testWidgets('a tap on the card body still opens the post page', (
      tester,
    ) async {
      await pumpHome(tester);
      await showPost(tester, 'Practice moved to 6');
      // The card's own padding, clear of every control in it.
      final card = tester.getTopLeft(find.byType(UserPostCard));
      await tester.tapAt(card + const Offset(6, 90));
      await tester.pumpAndSettle();
      expect(sheet(), findsNothing);
      expect(find.text('POST PAGE p1'), findsOneWidget);
    });

    testWidgets('the sheet has a handle, a title, a name for screen readers, '
        'and 48 dp targets', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpHome(tester);
      await openFromButton(tester);
      expect(find.byKey(const Key('comments-handle')), findsOneWidget);
      expect(
        tester.getSemantics(find.byType(CommentsSheetFrame)).label,
        contains('Comments'),
      );
      final close = tester.getSize(find.byTooltip('Close comments'));
      expect(close.width, greaterThanOrEqualTo(48));
      expect(close.height, greaterThanOrEqualTo(48));
      handle.dispose();
    });

    testWidgets('opens at about 75% of the screen and drags to full height', (
      tester,
    ) async {
      await pumpHome(tester);
      await openFromButton(tester);
      final screen = tester.view.physicalSize.height;
      final open = tester.getSize(sheet()).height;
      expect(open / screen, closeTo(0.75, 0.02));
      await tester.drag(
        find.byKey(const Key('comments-handle')),
        const Offset(0, -400),
      );
      await tester.pumpAndSettle();
      expect(tester.getSize(sheet()).height / screen, greaterThan(0.95));
    });

    testWidgets('closes with the close button, and a swipe down', (
      tester,
    ) async {
      await pumpHome(tester);
      await openFromButton(tester);
      await tester.tap(find.byTooltip('Close comments'));
      await tester.pumpAndSettle();
      expect(sheet(), findsNothing);

      await openFromButton(tester);
      await tester.fling(
        find.byKey(const Key('comments-handle')),
        const Offset(0, 600),
        2000,
      );
      await tester.pumpAndSettle();
      expect(sheet(), findsNothing);
    });

    testWidgets('closes with the back button', (tester) async {
      await pumpHome(tester);
      await openFromButton(tester);
      final binding = tester.binding;
      await binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(sheet(), findsNothing);
    });
  });

  group('writing', () {
    testWidgets('posting a comment shows it, and the card count follows', (
      tester,
    ) async {
      await pumpHome(tester);
      await openFromButton(tester);
      await write(tester, 'I am in');
      await send(tester);
      await tester.pumpAndSettle();
      expect(find.text('I am in'), findsOneWidget);
      expect(comments.comments.single.body, 'I am in');
      expect(userPosts.posts.single.commentCount, 1);
      // The card under the sheet says so.
      expect(find.text('1 comment'), findsOneWidget);
      // The box is empty again.
      expect(tester.widget<TextField>(box()).controller!.text, isEmpty);
    });

    testWidgets('a reply says who it answers, and can be cancelled', (
      tester,
    ) async {
      await pumpHome(tester);
      await addCommentsTo('p1');
      await tester.pump();
      await openFromButton(tester);
      await tester.tap(find.text('Reply'));
      await tester.pump();
      expect(find.text('Replying to Zed'), findsOneWidget);
      await tester.tap(find.byTooltip('Cancel reply'));
      await tester.pump();
      expect(find.text('Replying to Zed'), findsNothing);

      await tester.tap(find.text('Reply'));
      await tester.pump();
      await write(tester, 'Me too');
      await send(tester);
      await tester.pumpAndSettle();
      final reply = comments.comments.last;
      expect(reply.body, 'Me too');
      expect(reply.parentId, comments.comments.first.id);
      expect(find.text('Replying to Zed'), findsNothing);
      expect(find.text('Me too'), findsOneWidget);
    });

    testWidgets('you edit your own comment', (tester) async {
      await pumpHome(tester);
      await comments.addComment('p1', 'Original', testUser);
      await tester.pump();
      await openFromButton(tester);
      await tester.tap(find.text('Edit'));
      await tester.pump();
      expect(find.text('Editing your comment'), findsOneWidget);
      expect(tester.widget<TextField>(box()).controller!.text, 'Original');
      await write(tester, 'Changed');
      await tester.tap(find.byTooltip('Save comment'));
      await tester.pumpAndSettle();
      expect(comments.comments.single.body, 'Changed');
      expect(find.text('Changed'), findsOneWidget);
      expect(find.text('Editing your comment'), findsNothing);
    });

    testWidgets('you delete your own comment, with Undo', (tester) async {
      await pumpHome(tester);
      await comments.addComment('p1', 'Mine', testUser);
      await comments.addComment('p1', 'Theirs', zed);
      await tester.pump();
      await openFromButton(tester);
      expect(find.byTooltip('Delete comment'), findsNWidgets(1));
      await tester.tap(find.byTooltip('Delete comment'));
      await tester.pump();
      expect(find.text('Mine'), findsNothing);
      expect(find.text('Comment deleted'), findsOneWidget);
      // Undo brings it back before it is removed.
      await tester.tap(find.text('Undo'));
      await tester.pump();
      expect(find.text('Mine'), findsOneWidget);
      expect(comments.comments, hasLength(2));

      // Delete again and let the undo window pass.
      await tester.tap(find.byTooltip('Delete comment'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 10));
      await tester.pump();
      expect(comments.comments.map((c) => c.body), ['Theirs']);
    });

    testWidgets('you react to a comment from the sheet', (tester) async {
      await pumpHome(tester);
      await addCommentsTo('p1');
      await tester.pump();
      await openFromButton(tester);
      expect(find.byType(CommentTile), findsOneWidget);
      await tester.tap(
        find.descendant(
          of: find.byType(CommentTile),
          matching: find.text('Like'),
        ),
      );
      await tester.pump();
      await tester.pump();
      expect(userPosts.reactions.setCalls, isNotEmpty);
    });

    testWidgets('an unsent draft is kept when the sheet closes and reopens', (
      tester,
    ) async {
      await pumpHome(tester);
      await openFromButton(tester);
      await write(tester, 'Half a thought');
      await tester.tap(find.byTooltip('Close comments'));
      await tester.pumpAndSettle();
      expect(vm.commentDrafts.of('p1'), 'Half a thought');
      await openFromButton(tester);
      expect(
        tester.widget<TextField>(box()).controller!.text,
        'Half a thought',
      );
      // Sent, it is gone.
      await send(tester);
      await tester.pumpAndSettle();
      expect(vm.commentDrafts.of('p1'), isEmpty);
    });

    testWidgets('a failed send says why, inside the sheet', (tester) async {
      await pumpHome(
        tester,
        makeComments: (posts) => _FailingComments(posts: posts)
          ..failing = false
          ..failAdd = true,
      );
      await openFromButton(tester);
      await write(tester, 'Hello');
      await send(tester);
      await tester.pump();
      expect(find.byKey(const Key('comments-notice')), findsOneWidget);
      expect(find.textContaining('No network'), findsOneWidget);
      expect(comments.comments, isEmpty);
      // The words stay in the box to try again.
      expect(tester.widget<TextField>(box()).controller!.text, 'Hello');
    });
  });

  group('states', () {
    testWidgets('loading shows a spinner until the comments arrive', (
      tester,
    ) async {
      await pumpHome(
        tester,
        makeComments: (posts) =>
            _FailingComments(posts: posts)..failing = false,
      );
      final slow = comments as _FailingComments;
      slow.hold = Completer<void>();
      await comments.addComment('p1', 'Arrived', zed);
      await openFromButton(tester, settle: false);
      await tester.pump(const Duration(milliseconds: 400));
      expect(sheet(), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsWidgets);
      expect(find.text('Arrived'), findsNothing);
      slow.hold!.complete();
      await tester.pumpAndSettle();
      expect(find.text('Arrived'), findsOneWidget);
    });

    testWidgets("a post that's gone shows the comments without a box", (
      tester,
    ) async {
      await pumpHome(tester);
      await openFromButton(tester);
      expect(box(), findsOneWidget);
      userPosts.posts.clear();
      userPosts.changed();
      await tester.pumpAndSettle();
      expect(find.text('This post may have been deleted.'), findsOneWidget);
      expect(box(), findsNothing);
      expect(find.byTooltip('Post comment'), findsNothing);
    });

    testWidgets('an error shows the reason, and Retry loads again', (
      tester,
    ) async {
      await pumpHome(
        tester,
        makeComments: (posts) => _FailingComments(posts: posts),
      );
      final failing = comments as _FailingComments;
      await openFromButton(tester);
      expect(find.text('Retry'), findsOneWidget);
      expect(find.textContaining('No network'), findsOneWidget);
      failing.failing = false;
      await comments.addComment('p1', 'Back again', zed);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('Retry'), findsNothing);
      expect(find.text('Back again'), findsOneWidget);
    });

    testWidgets('offline shows a strip that goes when back online', (
      tester,
    ) async {
      final network = StreamController<bool>.broadcast();
      addTearDown(network.close);
      final connectivity = ConnectivityService(
        networkChanges: network.stream,
        probe: () async => true,
        probeEvery: const Duration(hours: 1),
        grace: Duration.zero,
      );
      addTearDown(connectivity.dispose);
      final outbox = OutboxRepository(
        store: MemoryOutboxStore(),
        connectivity: connectivity,
        auth: FakeAuthRepository(user: testUser),
        now: () => now,
      );
      addTearDown(outbox.dispose);
      await pumpHome(tester, outbox: outbox);
      await addCommentsTo('p1');
      await tester.pump();
      await openFromButton(tester);
      expect(find.byKey(const Key('comments-offline')), findsNothing);

      network.add(false);
      await tester.pump();
      await tester.pump();
      expect(find.byKey(const Key('comments-offline')), findsOneWidget);
      // What was loaded still reads.
      expect(find.text('From Zed 0'), findsOneWidget);

      network.add(true);
      await tester.pump();
      await tester.pump();
      expect(find.byKey(const Key('comments-offline')), findsNothing);
    });

    testWidgets('without the comments service, Comment still opens the page', (
      tester,
    ) async {
      await pumpHome(tester, withComments: false);
      await showPost(tester, 'Practice moved to 6');
      final button = find.descendant(
        of: find.byKey(const Key('post-footer-actions')),
        matching: find.byIcon(Icons.chat_bubble_outline),
      );
      await tester.ensureVisible(button.first);
      await tester.tap(button.first);
      await tester.pumpAndSettle();
      expect(sheet(), findsNothing);
      expect(find.text('POST PAGE p1'), findsOneWidget);
    });

    testWidgets('at 200% text nothing overflows', (tester) async {
      await pumpHome(tester, textScale: 2);
      // Home's own header overflows at 200% (not the sheet; found on the
      // baseline), so start counting once the sheet is about to open.
      tester.takeException();
      await addCommentsTo('p1', n: 2);
      await tester.pump();
      await openFromButton(tester);
      await tester.tap(find.text('Reply').first);
      await tester.pump();
      expect(tester.takeException(), isNull);
    });
  });

  group('review fixes', () {
    Future<void> openTeamSheet(WidgetTester tester) async {
      await showPost(tester, 'Wet fields.');
      final button = find.descendant(
        of: find.byKey(const Key('post-footer-actions')),
        matching: find.byIcon(Icons.chat_bubble_outline),
      );
      await tester.ensureVisible(button.last);
      await tester.tap(button.last);
      await tester.pumpAndSettle();
    }

    const zedC = TeamPostComment(
      id: 'c1',
      authorId: 'zed',
      authorName: 'Zed',
      body: 'From a blocked person',
    );
    const kiC = TeamPostComment(
      id: 'c2',
      authorId: 'ki',
      authorName: 'Ki',
      body: 'From a friend',
    );

    testWidgets('the Home team sheet hides comments by blocked people', (
      tester,
    ) async {
      await pumpHome(
        tester,
        team: true,
        moderation: FakeModerationRepository(
          blocks: const BlockList(hidden: {'zed'}),
        ),
      );
      teamPosts.comments['t1/tp1'] = [zedC, kiC];
      await openTeamSheet(tester);
      expect(find.text('From a friend'), findsOneWidget);
      expect(find.text('From a blocked person'), findsNothing);
    });

    testWidgets('and a block made while it is open hides them at once', (
      tester,
    ) async {
      final moderation = FakeModerationRepository();
      await pumpHome(tester, team: true, moderation: moderation);
      teamPosts.comments['t1/tp1'] = [zedC, kiC];
      await openTeamSheet(tester);
      expect(find.text('From a blocked person'), findsOneWidget);
      moderation.current = const BlockList(hidden: {'zed'});
      await tester.pump();
      expect(find.text('From a blocked person'), findsNothing);
    });

    testWidgets("the team page's own sheet hides them too", (tester) async {
      final repo = FakeTeamPostRepository()..comments['t1/tp1'] = [zedC, kiC];
      await tester.pumpWidget(
        ChangeNotifierProvider<ModerationRepository>.value(
          value: FakeModerationRepository(
            blocks: const BlockList(hidden: {'zed'}),
          ),
          child: MaterialApp(
            theme: AppTheme.light,
            home: Scaffold(
              body: TeamPostCommentsSheet(
                title: 'Post',
                create: () => TeamPostCommentsViewModel(
                  teamId: 't1',
                  postId: 'tp1',
                  repository: repo,
                  uid: testUser.uid,
                  canModerate: false,
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      expect(find.text('From a friend'), findsOneWidget);
      expect(find.text('From a blocked person'), findsNothing);
    });

    testWidgets('both sheets use one composer: hint, and send off when empty', (
      tester,
    ) async {
      await pumpHome(tester, team: true);
      await openFromButton(tester);
      expect(find.text('Add a comment…'), findsOneWidget);
      IconButton send() => tester.widget<IconButton>(
        find.widgetWithIcon(IconButton, Icons.send),
      );
      expect(send().onPressed, isNull);
      await write(tester, 'x');
      expect(send().onPressed, isNotNull);
      await tester.tap(find.byTooltip('Close comments'));
      await tester.pumpAndSettle();

      await openTeamSheet(tester);
      expect(find.text('Add a comment…'), findsOneWidget);
      expect(send().onPressed, isNull);
      await write(tester, 'y');
      expect(send().onPressed, isNotNull);
    });

    testWidgets('a comment just sent is scrolled into view, in both sheets', (
      tester,
    ) async {
      await pumpHome(tester, team: true);
      await addCommentsTo('p1', n: 25);
      await tester.pump();
      await openFromButton(tester);
      await write(tester, 'The newest one');
      await send(tester);
      await tester.pumpAndSettle();
      expect(
        tester.getRect(find.text('The newest one')).bottom,
        lessThanOrEqualTo(tester.getRect(box()).top),
      );
      await tester.tap(find.byTooltip('Close comments'));
      await tester.pumpAndSettle();

      teamPosts.comments['t1/tp1'] = [
        for (var i = 0; i < 25; i++)
          TeamPostComment(
            id: 'k$i',
            authorId: 'ki',
            authorName: 'Ki',
            body: 'Older $i',
          ),
      ];
      await openTeamSheet(tester);
      await write(tester, 'Team newest');
      await tester.tap(find.byTooltip('Post comment'));
      await tester.pumpAndSettle();
      expect(
        tester.getRect(find.text('Team newest')).bottom,
        lessThanOrEqualTo(tester.getRect(box()).top),
      );
    });

    for (final theme in GoldenTheme.values) {
      testWidgets('the sheet has a 1 px border in ${theme.name}', (
        tester,
      ) async {
        await pumpHome(tester, theme: theme);
        await openFromButton(tester);
        final material = tester.widget<Material>(
          find.descendant(of: sheet(), matching: find.byType(Material)).first,
        );
        final shape = material.shape! as OutlinedBorder;
        final c = (theme == GoldenTheme.dark ? AppTheme.dark : AppTheme.light)
            .extension<AppColors>()!;
        expect(shape.side, BorderSide(color: c.border));
      });
    }

    testWidgets('delete, cancel and close are 48 dp targets', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpHome(tester);
      await comments.addComment('p1', 'Mine', testUser);
      await comments.addComment('p1', 'Theirs', zed);
      await tester.pump();
      await openFromButton(tester);
      await tester.tap(find.text('Reply').first);
      await tester.pump();
      expect(find.byTooltip('Cancel reply'), findsOneWidget);
      for (final tip in ['Cancel reply', 'Delete comment', 'Close comments']) {
        final size = tester.getSemantics(find.byTooltip(tip).first).rect.size;
        expect(size.width, greaterThanOrEqualTo(48), reason: tip);
        expect(size.height, greaterThanOrEqualTo(48), reason: tip);
      }
      handle.dispose();
    });

    testWidgets('the team sheet delete and close are 48 dp too', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await pumpHome(tester, team: true);
      teamPosts.comments['t1/tp1'] = [
        const TeamPostComment(
          id: 'm',
          authorId: 'u1',
          authorName: 'Me',
          body: 'Mine',
        ),
      ];
      await openTeamSheet(tester);
      expect(find.byTooltip('Delete comment'), findsOneWidget);
      for (final tip in ['Delete comment', 'Close comments']) {
        final size = tester.getSemantics(find.byTooltip(tip)).rect.size;
        expect(size.width, greaterThanOrEqualTo(48), reason: tip);
        expect(size.height, greaterThanOrEqualTo(48), reason: tip);
      }
      handle.dispose();
    });
  });

  group('team posts', () {
    Future<void> openTeam(WidgetTester tester) async {
      await showPost(tester, 'Wet fields.');
      final button = find.descendant(
        of: find.byKey(const Key('post-footer-actions')),
        matching: find.byIcon(Icons.chat_bubble_outline),
      );
      await tester.ensureVisible(button.last);
      await tester.tap(button.last);
      await tester.pumpAndSettle();
    }

    testWidgets('a member opens the team post comments in the sheet', (
      tester,
    ) async {
      await pumpHome(tester, team: true);
      teamPosts.comments['t1/tp1'] = [
        const TeamPostComment(
          id: 'c1',
          authorId: 'zed',
          authorName: 'Zed',
          body: 'See you there',
        ),
      ];
      await openTeam(tester);
      expect(sheet(), findsOneWidget);
      expect(find.text('See you there'), findsOneWidget);
      await write(tester, 'Count me in');
      await tester.tap(find.byTooltip('Post comment'));
      await tester.pumpAndSettle();
      expect(teamPosts.comments['t1/tp1']!.last.body, 'Count me in');
      expect(find.text('Count me in'), findsOneWidget);
    });

    testWidgets('empty team thread, and its draft is kept', (tester) async {
      await pumpHome(tester, team: true);
      await openTeam(tester);
      expect(
        find.text('No comments yet. Start the conversation.'),
        findsOneWidget,
      );
      await write(tester, 'Maybe');
      await tester.tap(find.byTooltip('Close comments'));
      await tester.pumpAndSettle();
      await openTeam(tester);
      expect(tester.widget<TextField>(box()).controller!.text, 'Maybe');
    });

    testWidgets('without the API, members read but cannot write', (
      tester,
    ) async {
      await pumpHome(tester, team: true);
      teamPosts.canUseFeedExtras = false;
      await openTeam(tester);
      expect(find.text('Update the app to comment.'), findsOneWidget);
      expect(box(), findsNothing);
    });

    testWidgets('a post of a team the user is not on has no Comment button', (
      tester,
    ) async {
      await pumpHome(tester);
      expect(
        vm.canCommentOnTeamPost(
          TeamPostItem(
            teamId: 'zzz',
            teamName: 'Other',
            post: const TeamPost(id: 'x'),
          ),
        ),
        isFalse,
      );
    });
  });

  group('goldens (360 wide)', () {
    for (final theme in GoldenTheme.values) {
      testWidgets('the sheet with comments, ${theme.name}', (tester) async {
        await loadAppFonts(tester);
        await pumpHome(tester, theme: theme);
        await comments.addComment('p1', 'Count me in.', zed);
        await comments.addComment('p1', 'Same here, bringing cones.', testUser);
        await tester.pump();
        await openFromButton(tester);
        await expectLater(
          find.byType(CommentsSheetFrame),
          matchesGoldenFile(
            'goldens/home_comments_sheet.${theme.name}.360.png',
          ),
          skip: goldenSkip != null,
        );
      });
    }
  });
}

/// Comments that fail to load until [failing] is turned off.
class _FailingComments extends FakePostCommentRepository {
  _FailingComments({required super.posts});

  /// Holds the first answer until completed.
  Completer<void>? hold;
  bool failAdd = false;

  bool failing = true;

  @override
  Stream<List<PostComment>> watchComments(String postId, {int limit = 100}) {
    if (failing) return Stream.error(Exception('No network.'));
    return () async* {
      await hold?.future;
      yield* super.watchComments(postId, limit: limit);
    }();
  }

  @override
  Future<Result<String>> addComment(
    String postId,
    String body,
    AppUser author, {
    PostComment? replyTo,
  }) {
    if (failAdd) return Future.value(Result.error(Exception('No network.')));
    return super.addComment(postId, body, author, replyTo: replyTo);
  }
}
