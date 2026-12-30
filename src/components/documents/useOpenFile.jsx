import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { fileOf } from '../../services/documentService';
import { cloudFiles, getSyncState } from '../../sync/syncService';
import { openFile as openInApp, saveFile, safeFileName } from '../../platform/files';
import { FileViewer, viewKind } from './FileViewer';

/** The viewer names a file by its title; a ticket's title is its route, so it is shown under the file's own name. */
export const asFile = (n) => (n.kind === 'ticket' ? { ...n, title: n.fileName || 'Ticket' } : n);

/**
 * Opens the file of a ticket or a Documents file: in Onedesk's viewer, or in the app for it. `viewer(notes)` draws the
 * viewer while a file is open, with the files to step through.
 */
export function useOpenFile() {
  const toast = useToast();
  const [viewing, setViewing] = useState(null);

  const getFile = async (doc) => {
    const blob = await fileOf(doc, cloudFiles());
    if (blob) return blob;
    const { status } = getSyncState();
    const what = doc.kind === 'ticket' ? 'ticket' : 'file';
    toast.push({
      message:
        status === 'off' || status === 'signed-out'
          ? `This ${what} was added on another device. Sign in to sync in Settings to get it here too.`
          : `This ${what} isn't in the cloud yet. Open Onedesk on the device it was added on.`,
      duration: 6000,
    });
    return null;
  };
  const openElsewhere = async (doc) => {
    try {
      const blob = await getFile(doc);
      if (!blob) return;
      if (await openInApp(blob, safeFileName(doc.title))) return;
      if (await saveFile(blob, safeFileName(doc.title))) toast.success('Saved a copy.');
    } catch (err) {
      toast.error(err.message);
    }
  };
  const saveCopy = async (doc) => {
    try {
      const blob = await getFile(doc);
      if (blob && (await saveFile(blob, safeFileName(doc.title)))) toast.success('Saved a copy.');
    } catch (err) {
      toast.error(err.message);
    }
  };
  const open = (note) => {
    const doc = asFile(note);
    if (viewKind(doc)) setViewing(doc);
    else openElsewhere(doc);
  };
  const viewer = (notes) =>
    viewing && <FileViewer doc={viewing} docs={notes.map(asFile)} getFile={getFile} onOpenElsewhere={openElsewhere} onSave={saveCopy} onClose={() => setViewing(null)} />;
  return { open, viewer, viewing: !!viewing };
}
