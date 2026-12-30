import { OneArtifactExperience } from "@/components/OneArtifactExperience";
import { drawOneArtifactHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ invite?: string; room?: string }>;
}

/**
 * 설치·로그인 없이 바로 열리는 메인 화면 (서버에서 첫 추첨 스냅샷을 주입해 즉시 렌더링)
 */
export default async function HomePage({ searchParams }: HomePageProps) {
  const resolvedParams = await searchParams;
  const inviteId =
    typeof resolvedParams.invite === "string" && resolvedParams.invite.trim().length > 0
      ? resolvedParams.invite.trim()
      : null;
  const room =
    typeof resolvedParams.room === "string" && resolvedParams.room.trim().length > 0
      ? resolvedParams.room.trim()
      : null;

  const initialDraw = await drawOneArtifactHybrid({
    room,
    inviteId,
  });

  return (
    <OneArtifactExperience
      initialDraw={initialDraw}
      initialInviteId={inviteId}
    />
  );
}
