import { redirect } from "next/navigation";

type Props = { params: Promise<{ teamId: string }> };

/** Old link: the whiteboard list is gone, its plays are in the Playbook. */
export default async function TeamWhiteboardsIndex({ params }: Props) {
  const { teamId } = await params;
  redirect(`/teams/${encodeURIComponent(teamId)}/playbook`);
}
