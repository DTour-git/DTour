import { redirect } from 'next/navigation';
import { boardPicker, getDraft, getSubjectOptions, myPostingSocieties } from '@dtour/shared';
import { currentSession, currentUser } from '@/lib/supabase-server';
import { Composer } from './Composer';

export const metadata = { title: 'New post' };

export default async function NewPost({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; board?: string; title?: string; draft?: string }>;
}) {
  const sp = await searchParams;
  // Start the page's queries from the JWT's user id, alongside the profile lookup in currentUser(),
  // instead of after it (the proxy has already checked this session with Auth).
  const { sb, user } = await currentSession();
  if (!user) redirect('/login?next=/new');
  const [{ me }, boards, societies, subjects, draft] = await Promise.all([
    currentUser(),
    boardPicker(sb),
    myPostingSocieties(sb, user.userId),
    getSubjectOptions(sb),
    sp.draft ? getDraft(sb, user.userId, sp.draft) : null,
  ]);
  if (!me) redirect('/login?next=/new');
  return (
    <Composer
      me={me.profile}
      boards={boards}
      societies={societies}
      subjects={subjects}
      initialType={sp.type}
      initialBoard={sp.board}
      initialTitle={sp.title}
      initialDraft={draft}
    />
  );
}
