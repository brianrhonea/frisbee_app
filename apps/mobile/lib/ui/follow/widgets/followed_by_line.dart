import 'package:flutter/material.dart';

import '../../../domain/models/follow_list.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/avatar.dart';

/// "Followed by samortiz, jopark and 6 others you follow", under a
/// player's name, with up to three faces. A link to their followers when
/// [onTap] is given.
///
/// Website counterpart: the profile's "Followed by" line (apps/web).
class FollowedByLine extends StatelessWidget {
  const FollowedByLine({super.key, required this.followedBy, this.onTap});

  final FollowedBy followedBy;
  final VoidCallback? onTap;

  /// Up to two usernames (names where there's none).
  static List<String> namesOf(FollowedBy f) => [
    for (final p in f.people.take(2)) p.username ?? p.name,
  ];

  /// The line in words, the names marked for bold.
  static List<({String text, bool strong})> parts(FollowedBy f) {
    final names = namesOf(f);
    final others = f.count - names.length;
    return [
      (text: 'Followed by ', strong: false),
      for (final (i, n) in names.indexed) ...[
        if (i > 0) (text: others > 0 ? ', ' : ' and ', strong: false),
        (text: n, strong: true),
      ],
      if (others > 0) ...[
        (text: ' and ', strong: false),
        (text: '$others ${others == 1 ? 'other' : 'others'}', strong: true),
        (text: ' you follow', strong: false),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final words = parts(followedBy);
    final base = AppText.secondary.copyWith(fontSize: 13, color: c.muted);
    final row = ConstrainedBox(
      constraints: BoxConstraints(minHeight: onTap == null ? 32 : 48),
      child: Row(
        children: [
          AvatarStack(
            size: 28,
            max: 3,
            items: [
              for (final p in followedBy.people)
                (name: p.name, imageUrl: p.photoUrl),
            ],
          ),
          const SizedBox(width: AppSpace.sm + 2),
          Expanded(
            child: Text.rich(
              TextSpan(
                children: [
                  for (final w in words)
                    TextSpan(
                      text: w.text,
                      style: w.strong
                          ? TextStyle(fontWeight: FontWeight.w600, color: c.ink)
                          : null,
                    ),
                ],
              ),
              style: base,
            ),
          ),
        ],
      ),
    );
    return Semantics(
      container: true,
      button: onTap != null,
      label: words.map((w) => w.text).join(),
      excludeSemantics: true,
      onTap: onTap,
      child: onTap == null
          ? row
          : InkWell(
              borderRadius: BorderRadius.circular(AppRadius.control),
              onTap: onTap,
              child: row,
            ),
    );
  }
}
