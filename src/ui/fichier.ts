// T-155 : prépare un fichier choisi par l'AM pour le coffre de documents. PDF gardé tel quel (10 Mo au plus) ; photo
// redessinée en JPEG (2 400 px au plus sur le grand côté) : plus légère, et sans les données cachées de l'appareil photo
// (position GPS, modèle du téléphone), qui ne survivent pas au dessin.
import { TAILLE_MAX, type DocContrat } from '../engine/documents';

export type RefusFichier = 'format' | 'taille' | 'image';
export class FichierRefuse extends Error {
  constructor(public raison: RefusFichier) { super(raison); }
}

const COTE_MAX = 2400;

export async function preparerFichier(f: File): Promise<{ mime: DocContrat['mime']; data: Uint8Array<ArrayBuffer> }> {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
    if (f.size > TAILLE_MAX) throw new FichierRefuse('taille');
    return { mime: 'application/pdf', data: new Uint8Array(await f.arrayBuffer()) };
  }
  if (!f.type.startsWith('image/') && !/\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)) throw new FichierRefuse('format');
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new FichierRefuse('image'); }
    const r = Math.min(1, COTE_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * r));
    cv.height = Math.max(1, Math.round(img.naturalHeight * r));
    const g = cv.getContext('2d');
    if (!g) throw new FichierRefuse('image');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
    if (!b) throw new FichierRefuse('image');
    if (b.size > TAILLE_MAX) throw new FichierRefuse('taille');
    return { mime: 'image/jpeg', data: new Uint8Array(await b.arrayBuffer()) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
