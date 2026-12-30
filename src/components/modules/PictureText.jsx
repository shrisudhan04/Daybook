import { useEffect, useState } from 'react';
import { ClipboardCopy, TextCursorInput } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { copyText } from '../../platform/vault';
import { readPicture } from '../../services/pictureText';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';

/** The words in a picture, to correct, copy, or put in the cell the picture is in. */
export function PictureTextDialog({ url, onPut, onClose }) {
  const toast = useToast();
  const [text, setText] = useState(null); // null while it is read
  const [done, setDone] = useState(0);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let gone = false;
    readPicture(url, (p) => !gone && setDone(p)).then(
      (found) => !gone && setText(found),
      () => !gone && setProblem("Couldn't read this picture. Close this and try again."),
    );
    return () => {
      gone = true;
    };
  }, [url]);
  const has = !!text?.trim();
  return (
    <Modal
      title="Text in this picture"
      size="lg"
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Back</Button>
          <Button
            icon={ClipboardCopy}
            disabled={!has}
            onClick={() =>
              copyText(text).then(
                () => toast.success('Copied.'),
                () => toast.error("Couldn't copy. Click the page and try again."),
              )
            }
          >
            Copy
          </Button>
          <Button variant="primary" icon={TextCursorInput} disabled={!has} onClick={() => onPut(text.trim())}>
            Add to the cell
          </Button>
        </>
      }
    >
      <div className="picture-text">
        <img src={url} alt="" />
        {problem ? (
          <p className="hint" role="alert">
            {problem}
          </p>
        ) : text === null ? (
          <div className="picture-text__wait" role="status">
            <span>Reading the text… {Math.round(done * 100)}%</span>
            <progress max="1" value={done} />
          </div>
        ) : (
          <Field label="Text" hint={text ? 'Check it before you use it: small or blurred letters can be read wrong.' : 'No text was found in this picture.'}>
            <textarea className="input" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}
