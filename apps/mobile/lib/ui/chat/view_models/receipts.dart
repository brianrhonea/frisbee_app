import 'message_thread_viewmodel.dart';

/// What the ticks under a message the server has show. [receiptsApply]:
/// whether a read may be shown at all (always in a group; in a
/// one-to-one, by the settings).
DeliveryState receiptState({
  required bool delivered,
  required bool read,
  required bool receiptsApply,
}) {
  if (read && receiptsApply) return DeliveryState.read;
  return delivered || read ? DeliveryState.delivered : DeliveryState.sent;
}
