import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ImageOff, Trash2 } from 'lucide-react';
import { Button, IconButton } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { imageBlob } from '../../services/cellImageService';
import { cloudFiles } from '../../sync/syncService';

/** The pictures of one table cell, one at a time, in a pop-up: arrows (or ← →) to go through them, save or remove. */
export function CellImageViewer({ tableId, images, start = 0, title, onRemove, onClose }) {
  const [index, setIndex] = useState(start);
  const [shown, setShown] = useState({ url: null, missing: false });
  const image = images[Math.min(index, images.length - 1)];

  useEffect(() => {
    if (!image) return undefined;
    let url = null;
    let gone = false;
    setShown({ url: null, missing: false });
    imageBlob(tableId, image, cloudFiles())
      .then((blob) => {
        if (gone) return;
        if (!blob) setShown({ url: null, missing: true });
        else {
          url = URL.createObjectURL(blob);
          setShown({ url, missing: false });
        }
      })
      .catch(() => !gone && setShown({ url: null, missing: true }));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [tableId, image?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!images.length) onClose();
  }, [images.length, onClose]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(images.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length]);

  if (!image) return null;
  const many = images.length > 1;
  return (
    <Modal
      title={title}
      size="lg"
      onRequestClose={onClose}
      className="img-viewer"
      footer={
        <>
          <span className="img-viewer__name" title={image.name}>
            {image.name}
            {many && <span className="img-viewer__count"> · {index + 1} of {images.length}</span>}
          </span>
          <Button variant="ghost" icon={Trash2} onClick={() => onRemove(image)}>
            Remove
          </Button>
          <Button
            variant="primary"
            icon={Download}
            disabled={!shown.url}
            onClick={() => {
              const a = document.createElement('a');
              a.href = shown.url;
              a.download = image.name;
              a.click();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="img-viewer__stage">
        {many && <IconButton className="img-viewer__nav is-prev" icon={ChevronLeft} size={20} label="Previous picture" disabled={index === 0} onClick={() => setIndex(index - 1)} />}
        {shown.url ? (
          <img key={image.id} className="img-viewer__img" src={shown.url} alt={image.name} />
        ) : shown.missing ? (
          <div className="img-viewer__missing">
            <ImageOff size={28} aria-hidden />
            This picture isn’t on this device yet. Sign in to sync, or open it on the device it was added on.
          </div>
        ) : (
          <div className="img-viewer__wait" aria-label="Loading" />
        )}
        {many && <IconButton className="img-viewer__nav is-next" icon={ChevronRight} size={20} label="Next picture" disabled={index === images.length - 1} onClick={() => setIndex(index + 1)} />}
      </div>
    </Modal>
  );
}
