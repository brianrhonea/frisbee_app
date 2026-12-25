import { redirect } from "next/navigation";

type Props = { params: Promise<{ teamId: string; playId: string }> };

/**
 * Old link (notifications still send it): a whiteboard is a play now.
 * "new" is the blank field with the pen; a saved one opens in the play editor.
 */
export default async function TeamWhiteboardPage({ params }: Props) {
  const { teamId, playId } = await params;
  const team = encodeURIComponent(teamId);
  if (playId === "new") redirect(`/teams/${team}/plays/new?board=1`);
  redirect(`/teams/${team}/plays/${encodeURIComponent(playId)}`);
}
