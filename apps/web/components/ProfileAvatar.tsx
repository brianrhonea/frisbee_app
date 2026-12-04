"use client";
import { useState } from "react";
import { Avatar } from "./Avatar";
import { NavIcon } from "./NavIcons";
import { PhotoViewer } from "./ui/PhotoViewer";

/** The profile header's picture: the base size (CSS scales it up with the screen, see .ui-cover-avatar). */
export const profileAvatarSize = 120;

/**
 * The profile picture in the header. With a photo it is a real button that opens the full-screen viewer
 * (anyone's profile); without one it is just the initials. While editing, a camera button on it changes
 * the photo instead and the picture is not a viewer button.
 */
export function ProfileAvatar({
  name,
  url,
  size = profileAvatarSize,
  onChangePhoto,
}: {
  name: string;
  url?: string | null;
  size?: number;
  /** Edit mode: the camera button's action. */
  onChangePhoto?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const face = <Avatar name={name} url={url ?? undefined} size={size} />;
  if (onChangePhoto) {
    return (
      <span className="profile-avatar profile-avatar-edit">
        {face}
        <button type="button" className="profile-avatar-camera" aria-label="Change profile photo" onClick={onChangePhoto}>
          <NavIcon name="camera" size={20} />
        </button>
      </span>
    );
  }
  if (!url) return <span className="profile-avatar">{face}</span>;
  return (
    <>
      <button type="button" className="profile-avatar profile-avatar-btn" aria-label={`View profile photo of ${name}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {face}
      </button>
      {open && <PhotoViewer url={url} label={`Profile photo of ${name}`} onClose={() => setOpen(false)} />}
    </>
  );
}
