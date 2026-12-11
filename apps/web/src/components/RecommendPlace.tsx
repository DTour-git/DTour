'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { IMAGE_MIME_TYPES, recommendPlace, saveWithUpload } from '@dtour/shared';
import { uploadPhoto } from '@/lib/upload-photo';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { Icon } from './Icon';
import { useShell } from './shell/Shell';
import { Dialog } from './Manage';

export function RecommendPlace() {
  const { requireMe, toast } = useShell();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ category: 'nearby', name: '', where: '', price: '' });
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    const me = requireMe();
    if (!me || !f.name.trim()) return;
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      const imagePath = photo ? await uploadPhoto(sb, me.id, photo) : null;
      await saveWithUpload(sb, imagePath, () =>
        recommendPlace(sb, {
          userId: me.id,
          category: f.category,
          name: f.name.trim(),
          whereLabel: f.where.trim(),
          priceLabel: f.price.trim(),
          imagePath,
        }),
      );
      toast('Thanks — added to Kahan chalein?');
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="btn btn-primary" onClick={() => requireMe() && setOpen(true)}>
        <Icon name="plus" size={17} />
        Recommend a place
      </button>
      {open && (
        <Dialog title="Recommend a place" onClose={() => setOpen(false)} width="min(440px, 100%)" zIndex={40}>
          <div className="seg">
            {[
              ['canteen', 'Canteen'],
              ['nearby', 'Khaana nearby'],
              ['chill', 'Chill spot'],
            ].map(([k, l]) => (
              <label key={k} className="seg-opt">
                <input type="radio" name="cat" checked={f.category === k} onChange={() => setF({ ...f, category: k })} />
                {l}
              </label>
            ))}
          </div>
          <input
            className="input"
            placeholder="Name — e.g. Sec-11 momo lane"
            aria-label="Name"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
            style={{ height: 40 }}
          />
          <input
            className="input"
            placeholder="Where — e.g. Rohini · after 8 pm"
            aria-label="Where"
            value={f.where}
            onChange={(e) => setF({ ...f, where: e.target.value })}
            style={{ height: 40 }}
          />
          <input
            className="input"
            placeholder="Price — e.g. ₹60 or ₹₹"
            aria-label="Price"
            value={f.price}
            onChange={(e) => setF({ ...f, price: e.target.value })}
            style={{ height: 40 }}
          />
          <label style={{ fontSize: 14 }}>
            Photo <input type="file" accept={IMAGE_MIME_TYPES.join(',')} onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
          </label>
          <div className="dialog-actions">
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Adding…' : 'Add'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
