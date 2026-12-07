import { redirect } from 'next/navigation';
import { getExamWindows, getLoungeRooms, getModQueue, getMySuspension, openReportCount, pickExamCountdown } from '@dtour/shared';
import { siteConfig } from '@/lib/page-data';
import { currentSession, currentUser } from '@/lib/supabase-server';
import { Shell } from '@/components/shell/Shell';
import { Header } from '@/components/shell/Header';
import { SearchPalette } from '@/components/shell/SearchPalette';
import { Lounge } from '@/components/shell/Lounge';

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // Everything that doesn't depend on the profile row loads alongside it; only moderators wait for it.
  const { sb, user } = await currentSession();
  const [{ me }, config, examWindows, rooms, mySuspension] = await Promise.all([
    currentUser(),
    siteConfig(),
    getExamWindows(sb),
    getLoungeRooms(sb),
    user ? getMySuspension(sb, user.userId) : null,
  ]);
  if (me && !me.profile.onboarded) redirect('/onboarding');
  const isMod = me?.profile.role === 'moderator' || me?.profile.role === 'admin';
  const [queue, reports] = isMod ? await Promise.all([getModQueue(sb), openReportCount(sb)]) : [null, 0];
  const exam = pickExamCountdown(examWindows, me?.profile ?? null);
  const suspension = me ? mySuspension : null;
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
