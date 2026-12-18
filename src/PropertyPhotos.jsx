import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Maximize, X } from 'lucide-react';
import { useTrip } from './data/viagens';
import usePagedMotion from './usePagedMotion';

const galleryRequests = new Map();

function readGalleries(url) {
  if (!galleryRequests.has(url)) {
    galleryRequests.set(url, fetch(url).then((response) => response.ok ? response.json() : {}).catch(() => ({})));
  }
  return galleryRequests.get(url);
}

function PhotoDialog({ photo, title, position, count, onMove, onClose, onError }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="property-photo-dialog" aria-label={`Galeria de ${title}`}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onKeyDown={(event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      if (!event.repeat) onMove(event.key === 'ArrowLeft' ? -1 : 1);
    }}>
    <button className="property-photo-expand" type="button" onClick={onClose} aria-label="Fechar galeria" autoFocus>
      <X size={23} aria-hidden="true" />
    </button>
    {photo ? <img key={photo.url} src={photo.url} alt={photo.legenda || `Foto ${position + 1} de ${title}`}
      draggable={false} referrerPolicy="no-referrer" onError={onError} />
      : <div className="missing-photo"><ImageOff size={28} aria-hidden="true" />Foto indisponível</div>}
    {count > 1 && <>
      <button className="property-photo-arrow photo-previous" type="button" aria-label="Foto anterior"
        disabled={position === 0} onClick={() => onMove(-1)}><ChevronLeft size={23} aria-hidden="true" /></button>
      <button className="property-photo-arrow photo-next" type="button" aria-label="Próxima foto"
        disabled={position === count - 1} onClick={() => onMove(1)}><ChevronRight size={23} aria-hidden="true" /></button>
      <span className="property-photo-count" aria-live="polite" aria-label={`Foto ${position + 1} de ${count}`}>{position + 1} / {count}</span>
    </>}
  </dialog>;
}

export default function PropertyPhotos({ listing, className, priority = false, eager = false, expandable = false, children }) {
  const { coverUrl, galleriesUrl } = useTrip();
  const [galleries, setGalleries] = useState(null);
  const [failed, setFailed] = useState(() => new Set());
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef(null);
  const track = useRef(null);
  useEffect(() => {
    let mounted = true;
    readGalleries(galleriesUrl).then((data) => { if (mounted) setGalleries(data); });
    return () => { mounted = false; };
  }, [galleriesUrl]);
  const cover = listing.hasPhoto ? coverUrl(listing) : null;
  const photos = (galleries?.[listing.id] ?? []).filter(({ url }) => !failed.has(url));
  const frames = photos.length ? photos : [cover && !failed.has(cover) ? { url: cover } : null];
  const { page, goTo, move, dragHandlers } = usePagedMotion(track, { axis: 'x', count: frames.length, mouseDrag: true });
  const position = Math.min(page, frames.length - 1);
  const activePhoto = frames[position];

  function markFailed(photo, index) {
    if (index < position) goTo(position - 1, false);
    setFailed((current) => new Set(current).add(photo.url));
  }

  function keyboard(event) {
    if (frames.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) move(event.key === 'ArrowLeft' ? -1 : 1);
  }

  return <><div className={`${className} property-photos`} data-expandable={expandable} onKeyDown={keyboard}>
    {position === 0 && children}
    <div className="property-photo-track" ref={track} data-multiple={frames.length > 1}
      role="group" aria-label="Fotos do imóvel" tabIndex={frames.length > 1 ? 0 : undefined} {...dragHandlers}>
      {frames.map((photo, index) => <div className="property-photo-frame" key={photo?.url ?? 'missing'} aria-hidden={index !== position}>
        {Math.abs(index - position) < 2 && (photo
          ? <img src={photo.url} alt={photo.legenda || `Foto ${index + 1} de ${listing.title}`}
            loading={priority || eager ? 'eager' : 'lazy'} fetchPriority={priority && position === index ? 'high' : undefined}
            referrerPolicy="no-referrer" draggable={false} onError={() => markFailed(photo, index)}
            onClick={expandable && index === position ? () => setExpanded(true) : undefined} />
          : <div className="missing-photo"><ImageOff size={28} aria-hidden="true" />Foto indisponível</div>)}
      </div>)}
    </div>
    {expandable && activePhoto && <button type="button" ref={expandButton} className="property-photo-expand"
      aria-label="Ver fotos em tela cheia" onClick={() => setExpanded(true)}><Maximize size={19} aria-hidden="true" /></button>}
    {photos.length > 1 && <>
      <button type="button" className="property-photo-arrow photo-previous" aria-label="Foto anterior" disabled={position === 0}
        onClick={() => move(-1)}><ChevronLeft size={20} aria-hidden="true" /></button>
      <button type="button" className="property-photo-arrow photo-next" aria-label="Próxima foto" disabled={position === frames.length - 1}
        onClick={() => move(1)}><ChevronRight size={20} aria-hidden="true" /></button>
      <span className="property-photo-count" aria-live="polite" aria-label={`Foto ${position + 1} de ${photos.length}`}>{position + 1} / {photos.length}</span>
    </>}
  </div>
  {expanded && <PhotoDialog photo={activePhoto} title={listing.title} position={position} count={frames.length}
    onMove={(offset) => goTo(position + offset, false)}
    onError={() => markFailed(activePhoto, position)} onClose={() => {
      setExpanded(false);
      requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true }));
    }} />}
  </>;
}
