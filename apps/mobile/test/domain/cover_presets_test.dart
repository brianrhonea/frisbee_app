import 'package:flutter_test/flutter_test.dart';
import 'package:frisbee_app/domain/models/cover_presets.dart';

void main() {
  group('the list', () {
    test('has 26 unique designs, each with a name and fallback colour', () {
      expect(coverPresets, hasLength(26));
      expect({for (final p in coverPresets) p.id}, hasLength(26));
      for (final p in coverPresets) {
        expect(p.name, isNotEmpty);
        expect(isWellFormedCoverId(p.id), isTrue, reason: p.id);
        expect(p.fallback.a, 1.0, reason: '${p.id} is opaque');
      }
    });

    test('the default pool is the same 26 designs', () {
      expect(defaultCoverPool, hasLength(26));
      expect(defaultCoverPool.toSet(), {for (final p in coverPresets) p.id});
    });

    test('every group has designs', () {
      for (final g in CoverGroup.values) {
        expect(coverPresets.where((p) => p.group == g), isNotEmpty);
      }
    });

    test('lookup by id', () {
      expect(coverPresetById('beach')?.name, 'Beach');
      expect(coverPresetById('nope'), isNull);
      expect(coverPresetById(null), isNull);
    });
  });

  group('defaultCoverPreset', () {
    test('is stable and always a design in the pool', () {
      for (final id in ['', 'a', 'uid_123', 'KxP9mQ2vR7', '日本語チーム']) {
        final d = defaultCoverPreset(id);
        expect(defaultCoverPool, contains(d));
        expect(defaultCoverPreset(id), d);
      }
    });

    test('spreads different ids over the pool', () {
      final seen = {
        for (var i = 0; i < 200; i++) defaultCoverPreset('team-$i'),
      };
      expect(seen.length, greaterThan(15));
    });
  });

  group('effectiveCover', () {
    const doc = 'doc-1';

    test('a photo wins over a chosen design', () {
      expect(
        effectiveCover(
          headerUrl: 'https://x.test/h.jpg',
          coverPreset: 'beach',
          docId: doc,
        ),
        const CoverPhoto('https://x.test/h.jpg'),
      );
    });

    test('the photo URL is trimmed; a blank one is no photo', () {
      expect(
        effectiveCover(headerUrl: '  https://x.test/h.jpg ', docId: doc),
        const CoverPhoto('https://x.test/h.jpg'),
      );
      expect(
        effectiveCover(headerUrl: '   ', coverPreset: 'park', docId: doc),
        const CoverDesign('park'),
      );
      expect(
        effectiveCover(headerUrl: '', docId: doc),
        CoverDesign(defaultCoverPreset(doc)),
      );
    });

    test('a chosen design shows', () {
      for (final p in coverPresets) {
        expect(
          effectiveCover(coverPreset: p.id, docId: doc),
          CoverDesign(p.id),
          reason: p.id,
        );
      }
    });

    test('nothing chosen: the default design for the doc', () {
      expect(effectiveCover(docId: doc), CoverDesign(defaultCoverPreset(doc)));
      expect(
        effectiveCover(headerUrl: null, coverPreset: null, docId: doc),
        CoverDesign(defaultCoverPreset(doc)),
      );
    });

    test('a newer well-formed design is still drawn, as not known', () {
      final c = effectiveCover(coverPreset: 'future-design-2027', docId: doc);
      expect(c, const CoverDesign('future-design-2027', known: false));
      expect((c as CoverDesign).preset, isNull);
    });

    test('a malformed id is ignored (it is never a path)', () {
      for (final bad in [
        '../secret',
        'Beach',
        'a b',
        'a--b',
        '-a',
        'a/b',
        'x' * 41,
      ]) {
        expect(
          effectiveCover(coverPreset: bad, docId: doc),
          CoverDesign(defaultCoverPreset(doc)),
          reason: bad,
        );
      }
    });
  });

  group('Storage URLs', () {
    test('the full and thumbnail paths', () {
      expect(coverPresetPath('beach'), 'covers/v1/beach.webp');
      expect(
        coverPresetPath('beach', thumb: true),
        'covers/v1/beach.thumb.webp',
      );
    });

    test('the public URL is encoded and has no token', () {
      expect(
        coverPresetUrl('b.firebasestorage.app', 'beach', thumb: true),
        'https://firebasestorage.googleapis.com/v0/b/b.firebasestorage.app/o/'
        'covers%2Fv1%2Fbeach.thumb.webp?alt=media',
      );
    });
  });
}
