// Pins the Dart port of covers.ts to packages/shared/fixtures/cover_presets,
// which the TypeScript side writes and checks: the design list (ids, names,
// groups, fallback colours, order), the frozen default pool, the default
// design per doc id, effectiveCover, the well-formed id check and the
// Storage paths and URLs. Read only: never refreshed from Dart.
import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/cover_presets.dart';

import 'fixture_file.dart';

String _hex(int argb) =>
    '#${(argb & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

void main() {
  final doc = readFixture('cover_presets/cases.json');
  final c = ((doc['cases'] as List).single as Map).cast<String, Object?>();
  List<Map<String, Object?>> rows(String key) => [
    for (final r in c[key] as List) (r as Map).cast<String, Object?>(),
  ];

  test('the design list, order, names, groups and colours match', () {
    final want = rows('presets');
    expect(coverPresets.length, want.length);
    for (var i = 0; i < want.length; i++) {
      final p = coverPresets[i];
      expect(p.id, want[i]['id'], reason: 'id at $i');
      expect(p.name, want[i]['name'], reason: p.id);
      expect(p.group.name, want[i]['group'], reason: p.id);
      expect(_hex(p.fallback.toARGB32()), want[i]['fallback'], reason: p.id);
    }
  });

  test('the default pool is the frozen list', () {
    expect(defaultCoverPool, (c['pool'] as List).cast<String>());
  });

  test('every default-pool design is a listed design', () {
    for (final id in defaultCoverPool) {
      expect(isCoverPresetId(id), isTrue, reason: id);
    }
  });

  test('defaultCoverPreset gives the shared answer for every doc id', () {
    final cases = rows('defaults');
    expect(cases, isNotEmpty);
    for (final r in cases) {
      expect(defaultCoverPreset('${r['docId']}'), r['id'], reason: '$r');
    }
  });

  test('effectiveCover gives the shared answer for every case', () {
    final cases = rows('effectiveCover');
    expect(cases, isNotEmpty);
    for (final r in cases) {
      final got = effectiveCover(
        headerUrl: r['headerUrl'] as String?,
        coverPreset: r['coverPreset'] as String?,
        docId: '${r['docId']}',
      );
      final want = (r['expected'] as Map).cast<String, Object?>();
      switch (got) {
        case CoverPhoto(:final url):
          expect(want['kind'], 'photo', reason: '$r');
          expect(url, want['url'], reason: '$r');
        case CoverDesign(:final id, :final known):
          expect(want['kind'], 'preset', reason: '$r');
          expect(id, want['id'], reason: '$r');
          expect(known, want['known'], reason: '$r');
      }
    }
  });

  test('isWellFormedCoverId gives the shared answer', () {
    final cases = rows('wellFormed');
    expect(cases, isNotEmpty);
    for (final r in cases) {
      expect(isWellFormedCoverId(r['id']), r['ok'], reason: '$r');
    }
  });

  test('Storage paths and URLs match', () {
    for (final r in rows('paths')) {
      expect(coverPresetPath('${r['id']}'), r['full']);
      expect(coverPresetPath('${r['id']}', thumb: true), r['thumb']);
    }
    final urls = rows('urls');
    expect(urls, isNotEmpty);
    for (final r in urls) {
      expect(
        coverPresetUrl(
          '${r['bucket']}',
          '${r['id']}',
          thumb: r['size'] == 'thumb',
        ),
        r['url'],
        reason: '$r',
      );
    }
  });
}
