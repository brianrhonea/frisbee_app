import 'package:flutter/widgets.dart';
import 'package:provider/provider.dart';

import '../../../domain/models/user_post.dart';
import '../../../domain/models/workout.dart';
import '../../../domain/models/workout_route.dart';
import '../view_models/post_routes_viewmodel.dart';

/// A post's workout with its route, wherever the route is kept. One inside
/// the post is used as it is. One kept apart ([Workout.hasRoute]) is read
/// when this is first built, through [PostRoutesViewModel]; [builder] then
/// gets `loading` while that is on its way, and afterwards the workout with
/// the route, or without one when it couldn't be read.
class PostRoute extends StatefulWidget {
  const PostRoute({super.key, required this.post, required this.builder});

  /// The post that owns the workout (for a repost, its original).
  final UserPost post;

  final Widget Function(BuildContext context, Workout workout, bool loading)
  builder;

  @override
  State<PostRoute> createState() => _PostRouteState();
}

class _PostRouteState extends State<PostRoute> {
  static bool _apart(UserPost post) =>
      post.workout!.hasRoute && post.workout!.route == null;

  /// Asked for when first shown, never on a rebuild: a failed read would
  /// otherwise be repeated for as long as the card shows.
  void _load() {
    if (!_apart(widget.post)) return;
    context.read<PostRoutesViewModel?>()?.load(widget.post.id);
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(PostRoute old) {
    super.didUpdateWidget(old);
    if (old.post.id != widget.post.id ||
        _apart(old.post) != _apart(widget.post)) {
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final workout = widget.post.workout!;
    if (!_apart(widget.post)) return widget.builder(context, workout, false);
    final id = widget.post.id;
    final (WorkoutRoute? route, bool loading) = context
        .select<PostRoutesViewModel?, (WorkoutRoute?, bool)>(
          (vm) => (vm?.routeFor(id), vm?.isLoading(id) ?? false),
        );
    return widget.builder(
      context,
      route == null ? workout : workout.copyWith(route: () => route),
      loading,
    );
  }
}
