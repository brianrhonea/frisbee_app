// App Store and Google Play marketing screenshots, on fake data. Skipped
// unless asked for (see docs/store/README.md):
//   flutter test test/screenshots/store_test.dart \
//     --dart-define=STORE_SHOTS=<out dir>
// Writes opaque RGB PNGs (no alpha channel, as the App Store requires):
//   <out>/iphone-69/NN-name-{raw,framed}.png   1320x2868
//   <out>/ipad-13/NN-name-{raw,framed}.png     2064x2752
//   <out>/play/feature-graphic.png             1024x500
//   <out>/play/icon-512.png                    512x512
// All people, teams and events are fictional; dates are in spring 2027.
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/data/repositories/auth/auth_repository.dart';
import 'package:frisbee_app/data/repositories/calendar/calendar_repository.dart';
import 'package:frisbee_app/data/repositories/chat/chat_repository.dart';
import 'package:frisbee_app/data/repositories/direct_message/direct_message_repository.dart';
import 'package:frisbee_app/data/repositories/discover/discover_repository.dart';
import 'package:frisbee_app/data/repositories/event/event_repository.dart';
import 'package:frisbee_app/data/repositories/follow/follow_repository.dart';
import 'package:frisbee_app/data/repositories/group_tournament/group_tournament_repository.dart';
import 'package:frisbee_app/data/repositories/hosted_tournament/hosted_tournament_repository.dart';
import 'package:frisbee_app/data/repositories/meeting/meeting_repository.dart';
import 'package:frisbee_app/data/repositories/notification/notification_repository.dart';
import 'package:frisbee_app/data/repositories/people/people_repository.dart';
import 'package:frisbee_app/data/repositories/personal/personal_repository.dart';
import 'package:frisbee_app/data/repositories/playbook/play_repository.dart';
import 'package:frisbee_app/data/repositories/post_comment/post_comment_repository.dart';
import 'package:frisbee_app/data/repositories/profile/profile_repository.dart';
import 'package:frisbee_app/data/repositories/ranking/ranking_repository.dart';
import 'package:frisbee_app/data/repositories/stats/stats_repository.dart';
import 'package:frisbee_app/data/repositories/team/team_repository.dart';
import 'package:frisbee_app/data/repositories/team_post/team_post_repository.dart';
import 'package:frisbee_app/data/repositories/theme/theme_repository.dart';
import 'package:frisbee_app/data/repositories/user_post/user_post_repository.dart';
import 'package:frisbee_app/data/repositories/video/video_repository.dart';
import 'package:frisbee_app/data/repositories/voice/voice_repository.dart';
import 'package:frisbee_app/data/repositories/workout_recorder/workout_recorder.dart';
import 'package:frisbee_app/data/services/file_picker_service.dart';
import 'package:frisbee_app/data/services/location_service.dart';
import 'package:frisbee_app/domain/models/app_user.dart';
import 'package:frisbee_app/domain/models/chat.dart';
import 'package:frisbee_app/domain/models/direct_message.dart';
import 'package:frisbee_app/domain/models/discover.dart';
import 'package:frisbee_app/domain/models/follow.dart';
import 'package:frisbee_app/domain/models/group_tournament.dart';
import 'package:frisbee_app/domain/models/hosted_tournament.dart';
import 'package:frisbee_app/domain/models/player_profile.dart';
import 'package:frisbee_app/domain/models/reactions.dart';
import 'package:frisbee_app/domain/models/team.dart';
import 'package:frisbee_app/domain/models/team_event.dart';
import 'package:frisbee_app/domain/models/team_post.dart';
import 'package:frisbee_app/domain/models/user_post.dart';
import 'package:frisbee_app/routing/router.dart';
import 'package:frisbee_app/routing/routes.dart';
import 'package:frisbee_app/ui/core/themes/theme.dart';
import 'package:frisbee_app/ui/core/ui/hylite_mark.dart';
import 'package:frisbee_app/ui/tournaments/view_models/hosted_tournament_viewmodel.dart';
import 'package:frisbee_app/ui/tournaments/widgets/hosted_tournament_screen.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../data/workout_recorder_test.dart' show FakeLocationService;
import '../testing/discover_fakes.dart';
import '../testing/fakes.dart';
import '../testing/group_tournament_fakes.dart';
import '../testing/hosted_tournament_fakes.dart';
import '../testing/meeting_fakes.dart';
import '../testing/mock_stats_repository.dart';
import '../testing/social_fakes.dart';
import '../testing/video_fakes.dart';
import '../testing/voice_fakes.dart';
import '../ui/explore_test.dart' show FakeRankingRepository;

const _out = String.fromEnvironment('STORE_SHOTS');

/// The post card whose top edge starts Home's screenshot.
const _homeAnchor = String.fromEnvironment(
  'STORE_HOME',
  defaultValue: 'Sam Ortiz',
);

// ---------------------------------------------------------------- devices

class _Device {
  const _Device({
    required this.dir,
    required this.width,
    required this.height,
    required this.dpr,
    required this.topInset,
    required this.bottomInset,
    required this.framed,
  });

  final String dir;

  /// Logical size and pixel ratio: width * dpr x height * dpr is the exact
  /// store size.
  final double width;
  final double height;
  final double dpr;
  final double topInset;
  final double bottomInset;

  /// Layout of the framed variant, in output pixels.
  final _Framing framed;

  int get pxW => (width * dpr).round();
  int get pxH => (height * dpr).round();
}

class _Framing {
  const _Framing({
    required this.sideMargin,
    required this.frameTop,
    required this.bezel,
    required this.captionSize,
    required this.captionTop,
    required this.captionMaxWidth,
    required this.cornerRadius,
  });

  final double sideMargin;
  final double frameTop;
  final double bezel;
  final double captionSize;
  final double captionTop;
  final double captionMaxWidth;
  final double cornerRadius;
}

const _phone = _Device(
  dir: 'iphone-69',
  width: 440,
  height: 956,
  dpr: 3,
  topInset: 62,
  bottomInset: 34,
  framed: _Framing(
    sideMargin: 120,
    frameTop: 600,
    bezel: 18,
    captionSize: 116,
    captionTop: 150,
    captionMaxWidth: 1120,
    cornerRadius: 150,
  ),
);

const _tablet = _Device(
  dir: 'ipad-13',
  width: 1032,
  height: 1376,
  dpr: 2,
  topInset: 24,
  bottomInset: 20,
  framed: _Framing(
    sideMargin: 150,
    frameTop: 520,
    bezel: 24,
    captionSize: 128,
    captionTop: 130,
    captionMaxWidth: 1800,
    cornerRadius: 80,
  ),
);

// ----------------------------------------------------------------- screens

class _Shot {
  const _Shot(this.file, this.caption);
  final String file;
  final String caption;
}

const _shots = [
  _Shot('01-home', 'Your team, all in one place'),
  _Shot('02-schedule', 'RSVP in one tap'),
  _Shot('03-chat', 'Chat with your whole team'),
  _Shot('04-tournament', 'Live pools and brackets'),
  _Shot('05-profile', 'Track your season'),
  _Shot('06-discover', 'Find pickup and tournaments'),
];

// ------------------------------------------------------------------- fonts

Future<void> _loadFonts() async {
  Future<void> family(String name, List<String> files) async {
    final loader = FontLoader(name);
    for (final f in files) {
      final bytes = File(f).readAsBytesSync();
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
  }

  await family('Inter', [
    for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold'])
      'assets/fonts/Inter-$w.ttf',
  ]);
  await family('Barlow Condensed', [
    for (final w in ['Bold', 'ExtraBold', 'ExtraBoldItalic'])
      'assets/fonts/BarlowCondensed-$w.ttf',
  ]);
  var dir = File(Platform.resolvedExecutable).parent;
  const icons = 'bin/cache/artifacts/material_fonts/materialicons-regular.otf';
  while (!File('${dir.path}/$icons').existsSync() && dir.parent != dir) {
    dir = dir.parent;
  }
  const emoji = 'C:/Windows/Fonts/seguiemj.ttf';
  if (File(emoji).existsSync()) await family('SegoeEmoji', [emoji]);
  await family('MaterialIcons', ['${dir.path}/$icons']);
}

/// The test environment has no emoji font: use Windows' own, so emoji
/// show as on a phone.
Widget _withEmoji(BuildContext context, Widget? child) {
  final base = Theme.of(context);
  const fallback = ['SegoeEmoji'];
  return Theme(
    data: base.copyWith(
      chipTheme: base.chipTheme.copyWith(
        labelStyle: (base.chipTheme.labelStyle ?? const TextStyle()).copyWith(
          fontFamilyFallback: fallback,
        ),
      ),
      textTheme: base.textTheme.apply(fontFamilyFallback: fallback),
      primaryTextTheme: base.primaryTextTheme.apply(
        fontFamilyFallback: fallback,
      ),
    ),
    child: DefaultTextStyle.merge(
      style: const TextStyle(fontFamilyFallback: fallback),
      child: child!,
    ),
  );
}

// ------------------------------------------------------------- PNG writing

final _crcTable = () {
  final t = Uint32List(256);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) {
      c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1;
    }
    t[n] = c;
  }
  return t;
}();

int _crc(List<int> bytes) {
  var c = 0xFFFFFFFF;
  for (final b in bytes) {
    c = _crcTable[(c ^ b) & 0xFF] ^ (c >> 8);
  }
  return c ^ 0xFFFFFFFF;
}

Uint8List _chunk(String type, List<int> data) {
  final out = BytesBuilder();
  final len = ByteData(4)..setUint32(0, data.length);
  out.add(len.buffer.asUint8List());
  final body = [...type.codeUnits, ...data];
  out.add(body);
  final crc = ByteData(4)..setUint32(0, _crc(body));
  out.add(crc.buffer.asUint8List());
  return out.toBytes();
}

/// An RGB (color type 2, no alpha) PNG of [rgba] pixels, which must all be
/// opaque: the alpha bytes are dropped.
Uint8List _encodeRgbPng(int w, int h, Uint8List rgba) {
  final raw = Uint8List(h * (1 + w * 3));
  var o = 0;
  for (var y = 0; y < h; y++) {
    raw[o++] = 0; // filter: none
    var i = y * w * 4;
    for (var x = 0; x < w; x++) {
      raw[o++] = rgba[i];
      raw[o++] = rgba[i + 1];
      raw[o++] = rgba[i + 2];
      if (rgba[i + 3] != 255) {
        throw StateError('Pixel ($x,$y) is not opaque');
      }
      i += 4;
    }
  }
  final ihdr = ByteData(13)
    ..setUint32(0, w)
    ..setUint32(4, h)
    ..setUint8(8, 8)
    ..setUint8(9, 2);
  final out = BytesBuilder()
    ..add([137, 80, 78, 71, 13, 10, 26, 10])
    ..add(_chunk('IHDR', ihdr.buffer.asUint8List()))
    ..add(_chunk('IDAT', ZLibCodec(level: 6).encode(raw)))
    ..add(_chunk('IEND', const []));
  return out.toBytes();
}

Future<void> _writePng(ui.Image image, String path) async {
  final data = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
  final png = _encodeRgbPng(
    image.width,
    image.height,
    data!.buffer.asUint8List(),
  );
  File(path)
    ..parent.createSync(recursive: true)
    ..writeAsBytesSync(png);
}

// ----------------------------------------------------------------- drawing

TextPainter _text(
  String s,
  double size,
  Color color, {
  FontWeight weight = FontWeight.w700,
  double? maxWidth,
  TextAlign align = TextAlign.left,
  double height = 1.12,
}) {
  final tp = TextPainter(
    text: TextSpan(
      text: s,
      style: TextStyle(
        fontFamily: 'Inter',
        fontSize: size,
        fontWeight: weight,
        color: color,
        height: height,
      ),
    ),
    textAlign: align,
    textDirection: TextDirection.ltr,
  )..layout(maxWidth: maxWidth ?? double.infinity);
  return tp;
}

/// A clean iOS status bar (9:41, full signal, Wi-Fi and battery) over the
/// top of the screen, and the home indicator at the bottom.
void _paintStatusBar(Canvas c, _Device d) {
  final s = d.dpr;
  final w = d.width;
  const ink = Color(0xFF0A0A0A);
  final phone = d.dir == 'iphone-69';
  final cy = (phone ? 31.0 : 13.0) * s;
  final time = _text('9:41', 17 * s, ink, weight: FontWeight.w600);
  final timeCx = (phone ? 68.0 : 52.0) * s;
  time.paint(c, Offset(timeCx - time.width / 2, cy - time.height / 2));

  final rightEdge = (w - (phone ? 34 : 28)) * s;
  final paint = Paint()..color = ink;
  // Battery.
  final bw = 27 * s, bh = 13 * s;
  final bx = rightEdge - bw - 2 * s;
  final outline = RRect.fromRectAndRadius(
    Rect.fromLTWH(bx, cy - bh / 2, bw, bh),
    Radius.circular(4 * s),
  );
  c.drawRRect(
    outline,
    Paint()
      ..color = ink.withValues(alpha: .4)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1 * s,
  );
  c.drawRRect(
    RRect.fromRectAndRadius(
      Rect.fromLTWH(bx + 2 * s, cy - bh / 2 + 2 * s, bw - 4 * s, bh - 4 * s),
      Radius.circular(2.2 * s),
    ),
    paint,
  );
  c.drawRRect(
    RRect.fromRectAndRadius(
      Rect.fromLTWH(bx + bw + 1.5 * s, cy - 2.2 * s, 1.6 * s, 4.4 * s),
      Radius.circular(1 * s),
    ),
    Paint()..color = ink.withValues(alpha: .4),
  );
  // Wi-Fi: three arcs and a dot.
  final wx = bx - 12 * s;
  final wb = cy + 5 * s;
  final arc = Paint()
    ..color = ink
    ..style = PaintingStyle.stroke
    ..strokeWidth = 2.1 * s
    ..strokeCap = StrokeCap.round;
  for (final r in [4.0, 7.6, 11.2]) {
    c.drawArc(
      Rect.fromCircle(center: Offset(wx, wb), radius: r * s),
      -math.pi * 0.75,
      math.pi * 0.5,
      false,
      arc,
    );
  }
  c.drawCircle(Offset(wx, wb), 1.5 * s, paint);
  // Signal: four bars.
  final sx = wx - 19 * s;
  for (var i = 0; i < 4; i++) {
    final h = (4.5 + i * 2.6) * s;
    c.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(sx + i * 4.2 * s, cy + 6 * s - h, 3 * s, h),
        Radius.circular(1 * s),
      ),
      paint,
    );
  }
  // Home indicator.
  c.drawRRect(
    RRect.fromRectAndRadius(
      Rect.fromCenter(
        center: Offset(w * s / 2, (d.height - 9) * s),
        width: 139 * s,
        height: 5 * s,
      ),
      Radius.circular(3 * s),
    ),
    Paint()..color = ink.withValues(alpha: .9),
  );
}

Future<ui.Image> _finish(void Function(Canvas) draw, int w, int h) async {
  final rec = ui.PictureRecorder();
  final c = Canvas(rec, Rect.fromLTWH(0, 0, w.toDouble(), h.toDouble()));
  draw(c);
  return rec.endRecording().toImage(w, h);
}

Future<ui.Image> _raw(ui.Image shot, _Device d) => _finish(
  (c) {
    c.drawRect(
      Rect.fromLTWH(0, 0, d.pxW.toDouble(), d.pxH.toDouble()),
      Paint()..color = Colors.white,
    );
    c.drawImage(shot, Offset.zero, Paint());
    _paintStatusBar(c, d);
  },
  d.pxW,
  d.pxH,
);

/// Brand background, caption on top and the (raw) screen in a rounded
/// device frame running off the bottom edge.
Future<ui.Image> _framed(ui.Image raw, _Device d, String caption) {
  final f = d.framed;
  final w = d.pxW.toDouble();
  final h = d.pxH.toDouble();
  return _finish(
    (c) {
      final bg = ui.Gradient.linear(Offset.zero, Offset(w, h), [
        hyliteIndigo,
        const Color(0xFF4338CA),
      ]);
      c.drawRect(Rect.fromLTWH(0, 0, w, h), Paint()..shader = bg);

      final cap = _text(
        caption,
        f.captionSize,
        Colors.white,
        weight: FontWeight.w800,
        maxWidth: f.captionMaxWidth,
        align: TextAlign.center,
        height: 1.1,
      );
      cap.paint(c, Offset((w - cap.width) / 2, (f.frameTop - cap.height) / 2));

      final frameW = w - 2 * f.sideMargin;
      final screenW = frameW - 2 * f.bezel;
      final scale = screenW / raw.width;
      final screenH = raw.height * scale;
      final frame = RRect.fromRectAndRadius(
        Rect.fromLTWH(f.sideMargin, f.frameTop, frameW, screenH + 2 * f.bezel),
        Radius.circular(f.cornerRadius),
      );
      // Soft shadow, bezel, then the screen clipped to its own radius.
      c.drawRRect(
        frame.shift(const Offset(0, 24)),
        Paint()
          ..color = const Color(0x55000000)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 40),
      );
      c.drawRRect(frame, Paint()..color = const Color(0xFF0B0B10));
      final screen = RRect.fromRectAndRadius(
        Rect.fromLTWH(
          f.sideMargin + f.bezel,
          f.frameTop + f.bezel,
          screenW,
          screenH,
        ),
        Radius.circular(f.cornerRadius - f.bezel),
      );
      c.save();
      c.clipRRect(screen);
      c.drawImageRect(
        raw,
        Rect.fromLTWH(0, 0, raw.width.toDouble(), raw.height.toDouble()),
        screen.outerRect,
        Paint()..filterQuality = FilterQuality.high,
      );
      c.restore();
    },
    d.pxW,
    d.pxH,
  );
}

// ------------------------------------------------------------------- test

void main() {
  final skip = _out.isEmpty ? 'pass --dart-define=STORE_SHOTS=<dir>' : null;
  final shot = GlobalKey();
  const mayaId = 'maya';
  const me = AppUser(
    uid: 'u1',
    email: 'jordan@example.com',
    displayName: 'Jordan Reyes',
  );

  DateTime d(int day, int hour, [int minute = 0]) =>
      DateTime(2027, 4, day, hour, minute);
  DateTime ago(int minutes) =>
      DateTime.now().subtract(Duration(minutes: minutes));

  late GoRouter appRouter;

  /// Pumps the whole app (Home, shell, every screen) on fictional data at
  /// [dev]'s size. [only] shows one screen instead of the router.
  Future<void> pumpApp(
    WidgetTester tester,
    _Device dev, {
    Widget? only,
    bool bigProfile = false,
  }) async {
    await tester.runAsync(_loadFonts);
    tester.view.physicalSize = Size(dev.width * dev.dpr, dev.height * dev.dpr);
    tester.view.devicePixelRatio = dev.dpr;
    final top = dev.topInset * dev.dpr;
    final bottom = dev.bottomInset * dev.dpr;
    tester.view.padding = FakeViewPadding(top: top, bottom: bottom);
    tester.view.viewPadding = FakeViewPadding(top: top, bottom: bottom);
    addTearDown(tester.view.reset);

    final teams = FakeTeamRepository();
    Team team(
      String id,
      String name,
      Map<String, TeamRole> members, {
      TeamKind kind = TeamKind.team,
      CompetitionLevel level = CompetitionLevel.club,
      String city = 'Riverside',
    }) => Team(
      id: id,
      name: name,
      division: Division.mixed,
      level: level,
      city: city,
      kind: kind,
      ownerId: members.keys.first,
      members: members,
      memberNames: const {
        'u1': 'Jordan Reyes',
        'coach': 'Riley Chen',
        'sam': 'Sam Ortiz',
        'jo': 'Jo Park',
        'ava': 'Ava Brooks',
        'dev': 'Dev Patel',
        mayaId: 'Maya Chen',
      },
    );
    teams.teams['t1'] = team('t1', 'Riverside Flyers', {
      'coach': TeamRole.owner,
      me.uid: TeamRole.player,
      'sam': TeamRole.player,
      'jo': TeamRole.player,
      'ava': TeamRole.player,
      'dev': TeamRole.player,
      mayaId: TeamRole.player,
    });
    teams.teams['t2'] = team('t2', 'Lakeshore Storm', {'cap': TeamRole.owner});
    teams.teams['g1'] = team(
      'g1',
      'Riverside Thursday Pickup',
      {'org': TeamRole.owner},
      kind: TeamKind.community,
      level: CompetitionLevel.pickup,
    );

    final events = FakeEventRepository()
      ..events['e1'] = TeamEvent(
        id: 'e1',
        title: 'Practice: zone offense and end-zone sets',
        startsAt: d(8, 18),
        endsAt: d(8, 20),
        location: 'Riverside Park, Field 2',
        notes:
            'Bring dark and light jerseys. Cones out by 5:45. Carpool from '
            "Sam's at 5:30.",
        rsvps: {
          me.uid: RsvpStatus.going,
          'sam': RsvpStatus.going,
          'coach': RsvpStatus.going,
          'ava': RsvpStatus.going,
          mayaId: RsvpStatus.going,
          'jo': RsvpStatus.maybe,
          'dev': RsvpStatus.notGoing,
        },
        poll: const EventPoll(
          question: 'Who can drive?',
          options: [
            PollOption(id: 'a', text: 'I can take 3'),
            PollOption(id: 'b', text: 'Need a ride'),
          ],
        ),
        votes: {
          'sam': ['a'],
          'jo': ['b'],
        },
      )
      ..events['e2'] = TeamEvent(
        id: 'e2',
        title: 'Spring Kickoff Tournament',
        type: EventType.tournament,
        startsAt: d(17, 8, 30),
        location: 'Lakeview Fields',
        rsvps: {me.uid: RsvpStatus.going},
      )
      ..events['e3'] = TeamEvent(
        id: 'e3',
        title: 'Team dinner',
        type: EventType.social,
        startsAt: d(9, 18, 30),
        location: "Sam's place",
        rsvps: const {'sam': RsvpStatus.going},
      );

    final chat = FakeChatRepository()
      ..rooms['general'] = ChatRoom.general()
      ..rooms['lines'] = const ChatRoom(id: 'lines', name: 'Lines & strategy')
      ..rooms['rides'] = const ChatRoom(id: 'rides', name: 'Carpool');
    ChatMessage msg(String id, String uid, String name, String text, int h) =>
        ChatMessage(
          id: id,
          authorId: uid,
          authorName: name,
          text: text,
          createdAt: DateTime(2027, 4, 7, h + 5, 5 + h),
        );
    chat.messages['general'] = [
      msg(
        'c13',
        'coach',
        'Riley Chen',
        'Welcome to the spring season, everyone!',
        2,
      ),
      msg('c14', 'sam', 'Sam Ortiz', 'Excited to get back on the field.', 2),
      msg(
        'c15',
        'ava',
        'Ava Brooks',
        'Are we doing the end-zone sets again?',
        3,
      ),
      msg(
        'c16',
        'coach',
        'Riley Chen',
        'Yes, plus a short scrimmage after.',
        3,
      ),
      msg('c17', 'dev', 'Dev Patel', 'I can bring the cones.', 4),
      msg('c18', 'jo', 'Jo Park', 'Thanks Dev!', 4),
      msg(
        'c7',
        'jo',
        'Jo Park',
        'Who is coming to the spring kickoff tournament?',
        5,
      ),
      msg(
        'c8',
        'ava',
        'Ava Brooks',
        'Count me in! Booking the hotel tonight.',
        5,
      ),
      msg(
        'c9',
        'dev',
        'Dev Patel',
        'In. Can we get the lines posted early this time?',
        6,
      ),
      msg(
        'c10',
        'coach',
        'Riley Chen',
        'Lines go up Friday night. Check the schedule for game times.',
        6,
      ),
      msg(
        'c11',
        mayaId,
        'Maya Chen',
        'Bringing the new disc order for everyone.',
        7,
      ),
      msg('c12', 'sam', 'Sam Ortiz', 'Legend. See you all Thursday.', 7),
      msg(
        'c1',
        'coach',
        'Riley Chen',
        'Field 2 tomorrow, bring both jerseys. Cones out by 5:45.',
        8,
      ),
      msg(
        'c2',
        'sam',
        'Sam Ortiz',
        "I'll bring the pull timer and the water jugs",
        8,
      ),
      msg(
        'c3',
        'ava',
        'Ava Brooks',
        'Can someone give me a ride from the north lot?',
        9,
      ),
      msg(
        'c4',
        me.uid,
        'Jordan Reyes',
        "I've got room for two, leaving at 5:15",
        9,
      ),
      msg('c5', 'jo', 'Jo Park', 'Perfect. See everyone at the field!', 10),
      msg(
        'c6',
        'coach',
        'Riley Chen',
        'Zone offense tonight, then a short scrimmage.',
        10,
      ),
    ];

    final dms = FakeDirectMessageRepository();
    for (final (uid, name, text) in [
      ('sam', 'Sam Ortiz', 'Want to throw before practice?'),
      ('jo', 'Jo Park', 'Sending the carpool plan tonight'),
    ]) {
      final other = UserProfile(uid: uid, name: name);
      dms.profiles.add(other);
      await dms.openConversation(me, other);
      await dms.sendMessage(
        Conversation.idFor(me.uid, uid),
        author: AppUser(uid: uid, displayName: name),
        text: text,
      );
    }

    final posts = FakeUserPostRepository();
    posts.posts.addAll([
      UserPost(
        id: 'p1',
        authorId: 'jo',
        authorName: 'Jo Park',
        body:
            'Huge layout D in the semis today. This team is going places. '
            'Thanks everyone who came out to cheer!',
        reactions: summarizeReactions({'like': 6, 'fire': 3}),
        commentCount: 4,
        createdAt: ago(14),
      ),
      UserPost(
        id: 'p2',
        authorId: 'sam',
        authorName: 'Sam Ortiz',
        body: 'Track session done. 6x400 at 1:20, legs are toast.',
        reactions: summarizeReactions({'like': 4}),
        commentCount: 1,
        createdAt: ago(41),
      ),
      UserPost(
        id: 'p3',
        authorId: mayaId,
        authorName: 'Maya Chen',
        body:
            'First practice of the spring season. Great turnout, new faces '
            'on the roster and the sun was out.',
        reactions: summarizeReactions({'like': 9}),
        commentCount: 2,
        createdAt: ago(95),
      ),
      UserPost(
        id: 'p4',
        authorId: 'ava',
        authorName: 'Ava Brooks',
        body: 'Hotel booked for the kickoff tournament. Who needs a room?',
        reactions: summarizeReactions({'like': 5}),
        commentCount: 3,
        createdAt: ago(230),
      ),
      UserPost(
        id: 'p5',
        authorId: 'dev',
        authorName: 'Dev Patel',
        body: 'New cones and pinnies are in. Thanks for the help, everyone.',
        reactions: summarizeReactions({'like': 7}),
        commentCount: 2,
        createdAt: ago(380),
      ),
    ]);
    // The profile page counts the player's posts: 24 in all.
    if (bigProfile) {
      for (var i = 0; i < 23; i++) {
        posts.posts.add(
          UserPost(
            id: 'pm$i',
            authorId: mayaId,
            authorName: 'Maya Chen',
            body: 'Practice recap, week ${i + 1}.',
            createdAt: ago(1500 + i * 700),
          ),
        );
      }
    }

    final teamPosts = FakeTeamPostRepository();
    teamPosts.posts['t1'] = [
      TeamPost(
        id: 'tp1',
        title: 'Bring both jerseys',
        body: 'Pool play starts at 9:00 sharp.',
        authorId: 'coach',
        authorName: 'Riley Chen',
        createdAt: ago(130),
      ),
    ];

    final profiles = FakeProfileRepository();
    profiles.profiles[mayaId] = PlayerProfile(
      uid: mayaId,
      name: 'Maya Chen',
      username: 'mayachen',
      details: const ProfileDetails(
        hometown: 'Riverside',
        bio: 'Handler. Loves a good flick break.',
      ),
      summary: ProfileSummary(
        teams: const [
          ProfileTeam(
            id: 't1',
            name: 'Riverside Flyers',
            subtitle: 'Club · Mixed',
            number: 12,
            position: 'Handler',
          ),
          ProfileTeam(
            id: 'g1',
            name: 'Riverside Thursday Pickup',
            kind: TeamKind.community,
          ),
        ],
        seasons: const {
          '2026': StatTotals(
            games: 16,
            points: 188,
            goals: 19,
            assists: 36,
            blocks: 9,
            completions: 276,
            throwaways: 17,
            catches: 121,
            drops: 5,
          ),
          '2027': StatTotals(
            games: 6,
            points: 74,
            goals: 9,
            assists: 15,
            blocks: 5,
            completions: 112,
            throwaways: 6,
            catches: 48,
            drops: 1,
          ),
        },
        games: [
          ProfileGame(
            teamName: 'Riverside Flyers',
            opponent: 'Lakeshore Storm',
            date: DateTime(2027, 3, 21),
            ourScore: 13,
            theirScore: 9,
            line: const StatTotals(goals: 2, assists: 4, blocks: 1),
          ),
          ProfileGame(
            teamName: 'Riverside Flyers',
            opponent: 'Harbor Hawks',
            date: DateTime(2027, 3, 20),
            ourScore: 11,
            theirScore: 12,
            line: const StatTotals(goals: 1, assists: 3, blocks: 2),
          ),
        ],
      ),
    );
    final follows = FakeFollowRepository();
    await follows.follow(me.uid, const FollowTarget.user(mayaId, 'Maya Chen'));
    await follows.follow(me.uid, const FollowTarget.user('sam', 'Sam Ortiz'));
    await follows.follow(me.uid, const FollowTarget.user('ava', 'Ava Brooks'));
    await follows.follow(me.uid, const FollowTarget.user('dev', 'Dev Patel'));
    follows.counts[FollowTarget.userKey(mayaId)] = const FollowCounts(
      followers: 186,
      following: 142,
    );

    // Tournaments Discover lists: published, upcoming, fictional hosts.
    final hosted = FakeHostedTournamentRepository();
    HostedTournament t(
      String id,
      String name,
      String host,
      int day,
      String place, {
      HostedKind kind = HostedKind.tournament,
    }) => HostedTournament(
      id: id,
      hostId: 'host-$id',
      hostName: host,
      name: name,
      startsOn: DateTime(2027, 4, day),
      endsOn: DateTime(2027, 4, day + 1),
      location: place,
      status: HostedStatus.registration,
      kind: kind,
      divisions: const [
        DivisionSummary(
          id: 'd1',
          division: Division.mixed,
          level: CompetitionLevel.club,
        ),
      ],
    );
    hosted.tournaments['u1'] = t(
      'u1',
      'Spring Kickoff Tournament',
      'Riverside Ultimate Club',
      17,
      'Lakeview Fields, Riverside',
    );
    hosted.tournaments['u2'] = t(
      'u2',
      'Harbor Open',
      'Harbor City Ultimate',
      24,
      'Harbor Sports Complex',
    );
    hosted.tournaments['u3'] = t(
      'u3',
      'Summit Mixed Classic',
      'Summit Ultimate Group',
      30,
      'Summit Valley Park',
    );

    final discover = FakeDiscoverRepository()
      ..events = [
        PublicTeamEvent(
          id: 'pk1',
          teamId: 'g1',
          teamName: 'Riverside Thursday Pickup',
          title: 'Thursday night pickup',
          type: EventType.pickup,
          startsAt: d(8, 18, 30),
          location: 'Riverside Park, Field 4',
        ),
        PublicTeamEvent(
          id: 'pk2',
          teamId: 'g1',
          teamName: 'Lakeshore Sunday Pickup',
          title: 'Sunday morning pickup',
          type: EventType.pickup,
          startsAt: d(11, 10),
          location: 'Lakeshore Meadow',
        ),
        PublicTeamEvent(
          id: 'pk3',
          teamId: 't2',
          teamName: 'Lakeshore Storm',
          title: 'Open practice: all levels welcome',
          type: EventType.practice,
          startsAt: d(14, 19),
          location: 'Lakeshore High field',
        ),
      ];

    final location = FakeLocationService();
    final auth = FakeAuthRepository(user: me);
    appRouter = router(
      auth,
      FakePersonalDetailsRepository(),
      FakeAgreementRepository(),
    );
    await tester.pumpWidget(
      RepaintBoundary(
        key: shot,
        child: MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthRepository>.value(value: auth),
            ChangeNotifierProvider<PersonalDetailsRepository>(
              create: (_) => FakePersonalDetailsRepository(),
            ),
            Provider<TeamRepository>.value(value: teams),
            ChangeNotifierProvider<ThemeRepository>.value(
              value: FakeThemeRepository(),
            ),
            Provider<PlayRepository>.value(value: FakePlayRepository()),
            Provider<NotificationRepository>.value(
              value: FakeNotificationRepository(feed: const []),
            ),
            Provider<DirectMessageRepository>.value(value: dms),
            Provider<ChatRepository>.value(value: chat),
            Provider<FilePickerService>.value(value: FakeFilePickerService()),
            Provider<EventRepository>.value(value: events),
            Provider<MeetingRepository>.value(value: FakeMeetingRepository()),
            Provider<CalendarRepository>.value(value: FakeCalendarRepository()),
            Provider<TeamPostRepository>.value(value: teamPosts),
            Provider<ProfileRepository>.value(value: profiles),
            Provider<StatsRepository>.value(
              value: MockStatsRepository(teamRepository: teams),
            ),
            Provider<FollowRepository>.value(value: follows),
            Provider<UserPostRepository>.value(value: posts),
            Provider<PostCommentRepository>.value(
              value: FakePostCommentRepository(posts: posts),
            ),
            Provider<GroupTournamentRepository>.value(
              value: FakeGroupTournamentRepository(),
            ),
            Provider<HostedTournamentRepository>.value(value: hosted),
            Provider<DiscoverRepository?>.value(value: discover),
            ChangeNotifierProvider<PeopleRepository>(
              create: (_) => FakePeopleRepository([
                const UserProfile(uid: mayaId, name: 'Maya Chen'),
                const UserProfile(uid: 'sam', name: 'Sam Ortiz'),
              ]),
            ),
            Provider<RankingRepository>.value(value: FakeRankingRepository()),
            Provider<LocationService>.value(value: location),
            ChangeNotifierProvider<WorkoutRecorder>(
              create: (_) => WorkoutRecorder(location: location),
            ),
            Provider<VideoRepository>.value(value: FakeVideoRepository()),
            ChangeNotifierProvider<VoiceRepository>.value(
              value: FakeVoiceRepository(me: me.uid),
            ),
          ],
          child: only != null
              ? MaterialApp(
                  debugShowCheckedModeBanner: false,
                  theme: AppTheme.light,
                  builder: _withEmoji,
                  home: only,
                )
              : MaterialApp.router(
                  debugShowCheckedModeBanner: false,
                  theme: AppTheme.light,
                  builder: _withEmoji,
                  routerConfig: appRouter,
                ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  /// The hosted tournament screen, mid-event on a spring Saturday (the
  /// view model's clock is fixed, so it reads as live).
  Future<Widget> tournamentScreen(WidgetTester tester) async {
    // Dated on the day the generator runs, around "now": some games are
    // final, some in progress, the rest upcoming, and the page reads Live.
    final real = DateTime.now();
    final base = DateTime(
      real.year,
      real.month,
      real.day,
      real.hour,
      real.minute - real.minute % 5,
    );
    DateTime at(int minutes) => base.add(Duration(minutes: minutes));
    final repo = FakeHostedTournamentRepository();
    const id = 'x1';
    final first = at(-150);
    final last = at(180);
    repo.tournaments[id] = HostedTournament(
      id: id,
      hostId: 'host',
      hostName: 'Riverside Ultimate Club',
      name: 'Spring Kickoff Tournament',
      startsOn: DateTime(first.year, first.month, first.day),
      endsOn: DateTime(last.year, last.month, last.day),
      location: 'Lakeview Fields, Riverside',
      status: HostedStatus.live,
      divisions: const [
        DivisionSummary(
          id: 'd1',
          division: Division.mixed,
          level: CompetitionLevel.club,
        ),
      ],
    );
    const names = {
      't1': 'Riverside Flyers',
      'hh': 'Harbor Hawks',
      'ls': 'Lakeshore Storm',
      'sm': 'Summit Mixed',
      'mp': 'Maple Park Mob',
      'cg': 'Cedar Grove',
      'bk': 'Birch Knoll',
    };
    repo.entries[id] = {
      for (final e in names.entries)
        e.key: TournamentEntry(
          teamId: e.key,
          teamName: e.value,
          divisionId: 'd1',
          status: EntryStatus.accepted,
        ),
    };
    repo.divisions[id] = {
      'd1': TournamentDivision(
        id: 'd1',
        division: Division.mixed,
        level: CompetitionLevel.club,
        settings: TournamentSettings(startsAt: first, fields: 3),
        seeds: names.keys.toList(),
      ),
    };
    var order = 0;
    GroupGame g(
      String pool,
      String a,
      String b,
      int field,
      int minutes, {
      int? sa,
      int? sb,
      (int, int)? running,
    }) {
      final o = order++;
      final starts = at(minutes);
      return GroupGame(
        id: 'g$o',
        order: o,
        stage: GameStage.pool,
        round: 1,
        label: pool == 'X' ? 'Crossover' : 'Pool $pool',
        poolId: pool,
        field: field,
        startsAt: starts,
        teamA: a,
        teamB: b,
        status: sa == null ? GameStatus.scheduled : GameStatus.done,
        scoreA: sa,
        scoreB: sb,
        live: running == null
            ? null
            : LiveScore(
                scoreA: running.$1,
                scoreB: running.$2,
                startedAt: starts,
                updatedAt: at(-1),
                by: 'cap',
              ),
      );
    }

    repo.games['$id/d1'] = [
      g('A', 't1', 'ls', 1, -150, sa: 13, sb: 11),
      g('A', 'hh', 'sm', 2, -150, sa: 9, sb: 13),
      g('B', 'mp', 'bk', 3, -150, sa: 13, sb: 8),
      g('A', 't1', 'sm', 1, -35, running: (7, 5)),
      g('A', 'hh', 'ls', 2, -35, running: (4, 6)),
      g('B', 'cg', 'bk', 3, -35, running: (8, 8)),
      g('X', 't1', 'mp', 1, 60),
      g('X', 'sm', 'cg', 2, 60),
      g('X', 'ls', 'bk', 3, 60),
      g('X', 'hh', 'mp', 1, 120),
      g('X', 'sm', 'bk', 2, 120),
    ];
    final teams = FakeTeamRepository();
    final vm = HostedTournamentViewModel(
      tournamentId: id,
      tournamentRepository: repo,
      teamRepository: teams,
      authRepository: FakeAuthRepository(user: me),
      postRepository: FakeTeamPostRepository(),
      now: DateTime.now,
    );
    addTearDown(vm.dispose);
    return HostedTournamentScreen(viewModel: vm);
  }

  Future<ui.Image> grab(WidgetTester tester, _Device dev) async {
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 300)),
    );
    await tester.pump();
    final boundary =
        shot.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    return (await tester.runAsync(
      () => boundary.toImage(pixelRatio: dev.dpr),
    ))!;
  }

  Future<void> emit(
    WidgetTester tester,
    _Device dev,
    int i,
    ui.Image img,
  ) async {
    await tester.runAsync(() async {
      final raw = await _raw(img, dev);
      final framed = await _framed(raw, dev, _shots[i].caption);
      await _writePng(raw, '$_out/${dev.dir}/${_shots[i].file}-raw.png');
      await _writePng(framed, '$_out/${dev.dir}/${_shots[i].file}-framed.png');
    });
  }

  for (final dev in [_phone, _tablet]) {
    testWidgets('store screenshots: ${dev.dir}', skip: skip != null, (
      tester,
    ) async {
      Future<void> route(int i, String location) async {
        await pumpApp(tester, dev);
        appRouter.go(location);
        await tester.pumpAndSettle();
        await emit(tester, dev, i, await grab(tester, dev));
      }

      await pumpApp(tester, dev);
      appRouter.go(Routes.home);
      await tester.pumpAndSettle();
      // Scrolled so the feed starts at the top edge of a card.
      final anchor = find.text(
        dev == _phone ? _homeAnchor : 'What are you working on this week?',
      );
      var card = find.ancestor(of: anchor, matching: find.byType(Card));
      if (card.evaluate().isEmpty) {
        card = find.ancestor(of: anchor, matching: find.byType(Material));
      }
      await Scrollable.ensureVisible(tester.element(card.first), alignment: 0);
      await tester.pumpAndSettle();
      await emit(tester, dev, 0, await grab(tester, dev));
      await route(1, Routes.event('t1', 'e1'));
      await route(2, Routes.chatRoom('t1', 'general'));

      await pumpApp(tester, dev, only: await tournamentScreen(tester));
      final tab = find.descendant(
        of: find.byType(TabBar),
        matching: find.text(
          const String.fromEnvironment('STORE_TAB', defaultValue: 'Schedule'),
        ),
      );
      if (tab.evaluate().isNotEmpty) {
        await tester.tap(tab);
        await tester.pumpAndSettle();
      }
      await emit(tester, dev, 3, await grab(tester, dev));

      // Over the tabs (no tab highlighted), as when opened from a chat.
      await pumpApp(tester, dev, bigProfile: true);
      appRouter.go(Routes.personOver(mayaId));
      await tester.pumpAndSettle();
      await emit(tester, dev, 4, await grab(tester, dev));
      await route(5, Routes.explorePath);
    });
  }

  testWidgets('play store graphics', skip: skip != null, (tester) async {
    await tester.runAsync(_loadFonts);
    await tester.runAsync(() async {
      // Feature graphic: brand background, the H and the tagline, centered.
      final fg = await _finish(
        (c) {
          const w = 1024.0, h = 500.0;
          c.drawRect(
            const Rect.fromLTWH(0, 0, w, h),
            Paint()
              ..shader = ui.Gradient.linear(Offset.zero, const Offset(w, h), [
                hyliteIndigo,
                const Color(0xFF4F46E5),
              ]),
          );
          final tag = _text(
            'Your ultimate frisbee team,\nall in one app',
            54,
            Colors.white,
            weight: FontWeight.w800,
            maxWidth: 900,
            align: TextAlign.center,
            height: 1.15,
          );
          const markW = 190.0;
          const scale = 1.25;
          const markH = hyliteHeight * scale;
          const gap = 36.0;
          final total = markH + gap + tag.height;
          final top = (h - total) / 2;
          c.save();
          c.translate((w - hyliteWidth * scale) / 2, top);
          c.scale(scale);
          c.drawPath(hylitePath(), Paint()..color = Colors.white);
          c.restore();
          tag.paint(c, Offset((w - tag.width) / 2, top + markH + gap));
          assert(markW == hyliteWidth);
        },
        1024,
        500,
      );
      await _writePng(fg, '$_out/play/feature-graphic.png');

      // Icon: the production app icon artwork, scaled to 512.
      final bytes = File('assets/brand/hylite_logo.png').readAsBytesSync();
      final codec = await ui.instantiateImageCodec(
        bytes,
        targetWidth: 512,
        targetHeight: 512,
      );
      final icon = (await codec.getNextFrame()).image;
      final out = await _finish(
        (c) {
          c.drawRect(
            const Rect.fromLTWH(0, 0, 512, 512),
            Paint()..color = Colors.white,
          );
          c.drawImage(
            icon,
            Offset.zero,
            Paint()..filterQuality = FilterQuality.high,
          );
        },
        512,
        512,
      );
      await _writePng(out, '$_out/play/icon-512.png');
    });
  });
}
