import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ImageOff, LayoutGrid, Pencil, ScanText, Trash2 } from 'lucide-react';
import { Button, IconButton } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { imageBlob } from '../../services/cellImageService';
import { PictureDraw } from './PictureDraw';
import { PictureTextDialog } from './PictureText';
import { cloudFiles } from '../../sync/syncService';

/** A picture's address on this page while it shows: { url, missing }. */
function usePicture(tableId, image) {
  const [shown, setShown] = useState({ url: null, missing: false });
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
  return shown;
}

export function Thumb({ tableId, image, number, count, onOpen }) {
  const { url, missing } = usePicture(tableId, image);
  return (
    <button type="button" className="img-thumb" onClick={onOpen} aria-label={`Open picture ${number} of ${count}: ${image.name}`}>
      <span className="img-thumb__box">
        {url ? <img src={url} alt="" /> : missing ? <ImageOff size={22} aria-hidden /> : <span className="img-viewer__wait" aria-hidden />}
      </span>
      <span className="img-thumb__name">{image.column ? `${image.column} · ${image.name}` : image.name}</span>
    </button>
  );
}

/**
 * Pictures of a table in a pop-up. Two or more open as small previews; choosing one shows it large. One opens
 * large straight away. In the large view, the arrows (or ← →) go through them. `images` may name their `column`.
 * `start` is the picture to open at once; `onText(image, text)` puts the words of a picture in its cell.
 */
export function CellImageViewer({ tableId, images, title, start, onRemove, onDraw, onText, onClose }) {
  const [index, setIndex] = useState(start !== undefined ? Math.max(0, images.findIndex((x) => x.id === start)) : images.length > 1 ? null : 0); // null: the previews
  const [reading, setReading] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const previews = index === null;
  const at = previews ? 0 : Math.min(index, images.length - 1);
  const image = images[at];
  const shown = usePicture(tableId, previews ? null : image);

  useEffect(() => {
    if (!images.length) onClose();
  }, [images.length, onClose]);

  useEffect(() => {
    if (previews || drawing) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowRight') setIndex(Math.min(images.length - 1, at + 1));
      if (e.key === 'ArrowLeft') setIndex(Math.max(0, at - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length, previews, drawing, at]);

  if (!image) return null;
  if (drawing && shown.url)
    return (
      <PictureDraw
        url={shown.url}
        image={image}
        onClose={() => setDrawing(false)}
        onSave={async (file) => {
          await onDraw(image, file);
          setDrawing(false);
        }}
      />
    );
  if (previews)
    return (
      <Modal title={title} size="lg" onRequestClose={onClose} footer={<Button variant="close" onClick={onClose}>Close</Button>}>
        <div className="img-thumbs">
          {images.map((x, i) => (
            <Thumb key={x.id} tableId={tableId} image={x} number={i + 1} count={images.length} onOpen={() => setIndex(i)} />
          ))}
        </div>
      </Modal>
    );

  if (reading && shown.url)
    return <PictureTextDialog url={shown.url} onPut={(text) => onText(image, text).then(onClose)} onClose={() => setReading(false)} />;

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
            {many && <span className="img-viewer__count"> · {at + 1} of {images.length}</span>}
          </span>
          {many && <IconButton className="img-tool status--purple" icon={LayoutGrid} size={18} label="All pictures" onClick={() => setIndex(null)} />}
          {onDraw && <IconButton className="img-tool status--orange" icon={Pencil} size={18} label="Draw" disabled={!shown.url} onClick={() => setDrawing(true)} />}
          {onText && <IconButton className="img-tool status--teal" icon={ScanText} size={18} label="Read text" disabled={!shown.url} onClick={() => setReading(true)} />}
          <IconButton
            className="img-tool status--blue"
            icon={Download}
            size={18}
            label="Save to this device"
            disabled={!shown.url}
            onClick={() => {
              const a = document.createElement('a');
              a.href = shown.url;
              a.download = image.name;
              a.click();
            }}
          />
          <IconButton className="img-tool status--red" icon={Trash2} size={18} label="Remove" onClick={() => onRemove(image)} />
        </>
      }
    >
      <div className="img-viewer__stage">
        {many && <IconButton className="img-viewer__nav is-prev" icon={ChevronLeft} size={20} label="Previous picture" disabled={at === 0} onClick={() => setIndex(at - 1)} />}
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
        {many && <IconButton className="img-viewer__nav is-next" icon={ChevronRight} size={20} label="Next picture" disabled={at === images.length - 1} onClick={() => setIndex(at + 1)} />}
      </div>
    </Modal>
  );
}
