import 'dart:convert';

import 'package:flutter/painting.dart' show Color;

/// Ready-made cover designs for profiles, teams, groups and clubs.
///
/// A Dart port of `packages/shared/src/covers.ts` (the website's twin): the
/// ids, names, groups and fallback colours, the frozen default pool, the
/// default design for a doc id and the photo-then-design-then-default rule.
/// `test/shared_fixtures/cover_presets_fixtures_test.dart` pins it to
/// `packages/shared/fixtures/cover_presets/cases.json`, so a change on one
/// side that isn't mirrored fails CI.
///
/// Ids are APPEND-ONLY and in picker order. The server accepts exactly this
/// list. A design added later goes at the end of [coverPresets] only, never
/// into [defaultCoverPool].

/// How the picker groups designs.
enum CoverGroup {
  scenes('Scenes'),
  sport('Sport'),
  colors('Colors');

  const CoverGroup(this.label);

  final String label;
}

/// One ready-made design.
class CoverPreset {
  const CoverPreset(this.id, this.name, this.group, this.fallback);

  final String id;
  final String name;
  final CoverGroup group;

  /// The picture's average colour: painted while it loads or offline.
  final Color fallback;
}

/// Every design, in picker order (the same as covers.ts).
const coverPresets = <CoverPreset>[
  CoverPreset(
    'golden-hour',
    'Golden hour',
    CoverGroup.scenes,
    Color(0xFF738860),
  ),
  CoverPreset(
    'night-stadium',
    'Night stadium',
    CoverGroup.scenes,
    Color(0xFF2B4A35),
  ),
  CoverPreset(
    'beach-sunset',
    'Beach sunset',
    CoverGroup.scenes,
    Color(0xFFB17F7E),
  ),
  CoverPreset(
    'misty-morning',
    'Misty morning',
    CoverGroup.scenes,
    Color(0xFF809887),
  ),
  CoverPreset(
    'disc-closeup',
    'Disc in the grass',
    CoverGroup.scenes,
    Color(0xFF7EA052),
  ),
  CoverPreset(
    'sunset-huck',
    'Sunset huck',
    CoverGroup.sport,
    Color(0xFFA453A2),
  ),
  CoverPreset('night-game', 'Night game', CoverGroup.sport, Color(0xFF13242D)),
  CoverPreset('beach', 'Beach', CoverGroup.sport, Color(0xFFA2D3C7)),
  CoverPreset(
    'field-lines',
    'Field lines',
    CoverGroup.sport,
    Color(0xFF21974C),
  ),
  CoverPreset(
    'disc-pattern',
    'Disc pattern',
    CoverGroup.sport,
    Color(0xFF463CCA),
  ),
  CoverPreset('park', 'Pickup park', CoverGroup.sport, Color(0xFF83AA97)),
  CoverPreset('grad-indigo', 'Indigo', CoverGroup.colors, Color(0xFF7547E1)),
  CoverPreset('grad-ocean', 'Ocean', CoverGroup.colors, Color(0xFF0FAFB5)),
  CoverPreset('grad-sunrise', 'Sunrise', CoverGroup.colors, Color(0xFFF7593A)),
  CoverPreset('grad-dusk', 'Dusk', CoverGroup.colors, Color(0xFF6E1A54)),
  CoverPreset('solid-slate', 'Slate', CoverGroup.colors, Color(0xFF324155)),
  CoverPreset('solid-teal', 'Teal', CoverGroup.colors, Color(0xFF0E766E)),
  CoverPreset('solid-amber', 'Amber', CoverGroup.colors, Color(0xFFD87706)),
  CoverPreset('solid-zinc', 'Light gray', CoverGroup.colors, Color(0xFFE4E4E6)),
  CoverPreset(
    'aerial-field',
    'Aerial Field',
    CoverGroup.scenes,
    Color(0xFF456515),
  ),
  CoverPreset(
    'golden-hour-disc',
    'Golden Hour Disc',
    CoverGroup.scenes,
    Color(0xFF776E40),
  ),
  CoverPreset(
    'sunset-stadium',
    'Sunset Stadium',
    CoverGroup.scenes,
    Color(0xFF7B4635),
  ),
  CoverPreset(
    'twilight-flight',
    'Twilight Flight',
    CoverGroup.sport,
    Color(0xFF254370),
  ),
  CoverPreset(
    'field-motion',
    'Field Motion',
    CoverGroup.sport,
    Color(0xFF276A49),
  ),
  CoverPreset(
    'neon-flight',
    'Neon Flight',
    CoverGroup.sport,
    Color(0xFF2D2E3B),
  ),
  CoverPreset(
    'summer-flight',
    'Summer Flight',
    CoverGroup.sport,
    Color(0xFF56A97A),
  ),
];

/// The designs a page without a cover draws by default, in a FIXED order.
/// THIS LIST MUST NEVER CHANGE: the default is picked by index, so any
/// change would swap the cover of every page that relies on it.
const defaultCoverPool = <String>[
  'golden-hour',
  'night-stadium',
  'beach-sunset',
  'misty-morning',
  'disc-closeup',
  'sunset-huck',
  'night-game',
  'beach',
  'field-lines',
  'disc-pattern',
  'park',
  'grad-indigo',
  'grad-ocean',
  'grad-sunrise',
  'grad-dusk',
  'solid-slate',
  'solid-teal',
  'solid-amber',
  'solid-zinc',
  'aerial-field',
  'golden-hour-disc',
  'sunset-stadium',
  'twilight-flight',
  'field-motion',
  'neon-flight',
  'summer-flight',
];

/// The design with [id], or null when this app doesn't list it.
CoverPreset? coverPresetById(String? id) {
  for (final p in coverPresets) {
    if (p.id == id) return p;
  }
  return null;
}

/// Whether [v] is one of the designs in this app's list.
bool isCoverPresetId(Object? v) => v is String && coverPresetById(v) != null;

final _wellFormed = RegExp(r'^[a-z0-9]+(?:-[a-z0-9]+)*$');

/// Whether [s] looks like a design id (lowercase words joined by single
/// hyphens, at most 40 characters). Used for designs added after this app
/// shipped; nothing else is trusted as a path.
bool isWellFormedCoverId(Object? s) =>
    s is String && s.length <= 40 && _wellFormed.hasMatch(s);

/// The Storage path of a design: `covers/v1/<id>.webp` (1500x500) or
/// `covers/v1/<id>.thumb.webp` (600x200).
String coverPresetPath(String id, {bool thumb = false}) =>
    'covers/v1/$id${thumb ? '.thumb.webp' : '.webp'}';

/// The public download URL of a design in Storage [bucket] (no token).
String coverPresetUrl(String bucket, String id, {bool thumb = false}) =>
    'https://firebasestorage.googleapis.com/v0/b/$bucket/o/'
    '${Uri.encodeComponent(coverPresetPath(id, thumb: thumb))}?alt=media';

/// The design shown when a page has no photo and no chosen design. Nothing
/// is written for it.
///
/// FNV-1a, 32 bit, over the UTF-8 bytes of [docId], modulo the pool size.
String defaultCoverPreset(String docId) {
  var h = 0x811C9DC5;
  for (final b in utf8.encode(docId)) {
    h ^= b;
    h = (h * 0x01000193) & 0xFFFFFFFF;
  }
  return defaultCoverPool[h % defaultCoverPool.length];
}

/// What a cover draws: a photo, or a design.
sealed class EffectiveCover {
  const EffectiveCover();
}

/// An uploaded cover photo.
class CoverPhoto extends EffectiveCover {
  const CoverPhoto(this.url);

  final String url;

  @override
  bool operator ==(Object other) => other is CoverPhoto && other.url == url;

  @override
  int get hashCode => url.hashCode;
}

/// A ready-made design. [known] is false for a well-formed id this app's list
/// lacks (a newer design): it is still drawn from Storage, with a neutral
/// fallback colour.
class CoverDesign extends EffectiveCover {
  const CoverDesign(this.id, {this.known = true});

  final String id;
  final bool known;

  /// The listed design, null when [known] is false.
  CoverPreset? get preset => known ? coverPresetById(id) : null;

  @override
  bool operator ==(Object other) =>
      other is CoverDesign && other.id == id && other.known == known;

  @override
  int get hashCode => Object.hash(id, known);
}

/// What to draw: the photo when there is one (a non-blank [headerUrl]), else
/// the chosen design, else the default for [docId]. The photo wins if a stale
/// doc holds both. A malformed or non-string [coverPreset] is ignored.
EffectiveCover effectiveCover({
  String? headerUrl,
  String? coverPreset,
  required String docId,
}) {
  final url = headerUrl?.trim() ?? '';
  if (url.isNotEmpty) return CoverPhoto(url);
  if (isCoverPresetId(coverPreset)) return CoverDesign(coverPreset!);
  if (isWellFormedCoverId(coverPreset)) {
    return CoverDesign(coverPreset!, known: false);
  }
  return CoverDesign(defaultCoverPreset(docId));
}
