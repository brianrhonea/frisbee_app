import '../../../domain/models/player_profile.dart';

/// The fields of the in-place profile editor that can show an error.
enum ProfileField { name, bio, location, pronouns, school, since }

/// The draft behind the in-place profile editor: what the user has typed
/// so far, whether it differs from what's saved, and the checks that run
/// before saving. The widgets only show it and send changes to it.
///
/// The username can't be changed once claimed, so it isn't part of the
/// draft. Photo changes save right away and aren't part of it either.
class ProfileEditForm {
  ProfileEditForm({
    required this.name,
    required ProfileDetails details,
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now,
       baseName = name,
       baseDetails = details,
       bio = details.bio,
       location = details.hometown,
       pronouns = details.pronouns,
       school = details.school,
       since = details.playingSince?.toString() ?? '',
       hand = details.throwingHand;

  final DateTime Function() _clock;

  /// What was saved when editing started (moved on after a partial save).
  String baseName;
  ProfileDetails baseDetails;

  String name;
  String bio;
  String location;
  String pronouns;
  String school;
  String since;
  ThrowingHand? hand;

  static const maxName = 60;
  static const maxShort = 60;
  static const maxPronouns = 30;
  static const earliestYear = 1960;

  /// Whether the name changed (it saves to the account).
  bool get nameChanged => name.trim() != baseName.trim();

  /// The details as drafted; the visibility settings stay as saved (they
  /// live in Settings → Privacy).
  ProfileDetails get details => ProfileDetails(
    bio: bio,
    pronouns: pronouns,
    hometown: location,
    school: school,
    throwingHand: hand,
    playingSince: int.tryParse(since.trim()),
    visibility: baseDetails.visibility,
  );

  bool get detailsChanged {
    final b = baseDetails;
    return bio.trim() != b.bio.trim() ||
        pronouns.trim() != b.pronouns.trim() ||
        location.trim() != b.hometown.trim() ||
        school.trim() != b.school.trim() ||
        since.trim() != (b.playingSince?.toString() ?? '') ||
        hand != b.throwingHand;
  }

  /// Whether anything differs from what's saved.
  bool get dirty => nameChanged || detailsChanged;

  /// An error per field that fails its check; empty when it can be saved.
  Map<ProfileField, String> validate() {
    final errors = <ProfileField, String>{};
    final n = name.trim();
    if (n.isEmpty) errors[ProfileField.name] = 'Enter your name';
    if (n.length > maxName) {
      errors[ProfileField.name] = 'Use $maxName characters or fewer';
    }
    if (bio.length > ProfileDetails.maxBio) {
      errors[ProfileField.bio] =
          'Use ${ProfileDetails.maxBio} characters or fewer';
    }
    if (location.length > maxShort) {
      errors[ProfileField.location] = 'Use $maxShort characters or fewer';
    }
    if (pronouns.length > maxPronouns) {
      errors[ProfileField.pronouns] = 'Use $maxPronouns characters or fewer';
    }
    if (school.length > maxShort) {
      errors[ProfileField.school] = 'Use $maxShort characters or fewer';
    }
    final s = since.trim();
    if (s.isNotEmpty) {
      final year = int.tryParse(s);
      final now = _clock().year;
      if (year == null || year < earliestYear || year > now) {
        errors[ProfileField.since] = 'Enter a year from $earliestYear to $now';
      }
    }
    return errors;
  }
}
