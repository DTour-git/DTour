import { redirect } from 'next/navigation';
import { getConfig, getExamCountdown, getLoungeRooms, getModQueue, getMySuspension, openReportCount } from '@dtour/shared';
import { currentUser } from '@/lib/supabase-server';
import { Shell } from '@/components/shell/Shell';
import { Header } from '@/components/shell/Header';
import { SearchPalette } from '@/components/shell/SearchPalette';
import { Lounge } from '@/components/shell/Lounge';

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const { sb, me } = await currentUser();
  if (me && !me.profile.onboarded) redirect('/onboarding');
  const isMod = me?.profile.role === 'moderator' || me?.profile.role === 'admin';
  const [config, exam, rooms, queue, reports, suspension] = await Promise.all([
    getConfig(sb),
    getExamCountdown(sb, me?.profile ?? null),
    getLoungeRooms(sb),
    isMod ? getModQueue(sb) : null,
    isMod ? openReportCount(sb) : 0,
    me ? getMySuspension(sb, me.userId) : null,
  ]);
  return (
    <Shell me={me?.profile ?? null} suspension={suspension}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="page">
        <Header config={config} exam={exam} modQueue={queue ? queue.articles.length + queue.revisions.length + reports : null} />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
      </div>
      <Lounge rooms={rooms} />
      <SearchPalette />
    </Shell>
  );
}
