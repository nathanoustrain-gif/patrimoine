import { useSyncExternalStore } from "react";
import { liveQuery } from "dexie";
import {
  doc,
  getDoc,
  onSnapshot,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db, type Card, type Sealed } from "../db/db";
import { cardPrice, sealedPrice } from "./collection";
import { fbStore } from "./firebase";
import { isSyncActive } from "./cloudsync";

/* ============================================================
   Partage public de la collection, en lecture seule.
   - shares/{id} : copie publique, lisible par quiconque a le lien
     (id aléatoire de 128 bits, non listable).
   - users/{uid}/stores/share : réglages privés du partage (id, options).
   Seuls les champs listés dans toPublicCard / toPublicSealed sont publiés :
   prix et dates d'achat, lieux, notes et alertes ne quittent jamais l'app.
   ============================================================ */

export interface ShareOptions {
  title: string;
  includeSealed: boolean;
  showValues: boolean;
}
export interface ShareConfig extends ShareOptions {
  id: string;
}
export interface PublicCard {
  name: string;
  setName?: string;
  number?: string;
  image?: string;
  imageLarge?: string;
  language: string;
  condition: string;
  quantity: number;
  /** cote unitaire (€), absente si le propriétaire masque les valeurs */
  price?: number;
}
export interface PublicSealed {
  name: string;
  setName?: string;
  type?: string;
  image?: string;
  quantity: number;
  price?: number;
}
export interface PublicShare extends ShareOptions {
  cards: PublicCard[];
  sealed: PublicSealed[];
  updatedAt: number;
}

const webUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined);
const euros = (n: number) => (n > 0 ? Math.round(n * 100) / 100 : undefined);

function toPublicCard(c: Card, showValues: boolean): PublicCard {
  return {
    name: c.name,
    setName: c.setName,
    number: c.number,
    image: webUrl(c.image),
    imageLarge: webUrl(c.imageLarge),
    language: c.language,
    condition: c.condition,
    quantity: c.quantity,
    price: showValues ? euros(cardPrice(c)) : undefined,
  };
}

function toPublicSealed(s: Sealed, showValues: boolean): PublicSealed {
  return {
    name: s.name,
    setName: s.setName,
    type: s.type,
    image: webUrl(s.image),
    quantity: s.quantity,
    price: showValues ? euros(sealedPrice(s)) : undefined,
  };
}

/** Contenu public + empreinte (pour ne republier que si quelque chose change). */
async function buildContent(o: ShareOptions) {
  const cards = await db.cards.orderBy("name").toArray();
  const sealed = o.includeSealed ? await db.sealed.orderBy("name").toArray() : [];
  const content = {
    title: o.title,
    includeSealed: o.includeSealed,
    showValues: o.showValues,
    cards: cards.map((c) => toPublicCard(c, o.showValues)),
    sealed: sealed.map((s) => toPublicSealed(s, o.showValues)),
  };
  const json = JSON.stringify(content);
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) >>> 0;
  return { ...content, hash: json.length + ":" + h };
}

/* ---- État courant, partagé avec l'interface ---- */
type State = { ready: boolean; config: ShareConfig | null };
let state: State = { ready: false, config: null };
const listeners = new Set<() => void>();
function setState(s: State) {
  state = s;
  listeners.forEach((l) => l());
}
export function useShare(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

let uid: string | null = null;
let unsubs: Array<() => void> = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const shareRef = (id: string) => doc(fbStore, "shares", id);
const configRef = (u: string) => doc(fbStore, "users", u, "stores", "share");

/** À appeler une fois la synchro du compte terminée. */
export function startShare(u: string) {
  if (uid === u || !isSyncActive(u)) return;
  stopShare();
  uid = u;
  unsubs.push(
    onSnapshot(
      configRef(u),
      (snap) => {
        setState({ ready: true, config: snap.exists() ? (snap.data() as ShareConfig) : null });
        schedulePublish();
      },
      () => setState({ ready: false, config: null }),
    ),
  );
  // Toute modification de la collection met à jour la page partagée.
  const sub = liveQuery(() =>
    Promise.all([db.cards.toArray(), db.sealed.toArray()]),
  ).subscribe(() => schedulePublish());
  unsubs.push(() => sub.unsubscribe());
}

export function stopShare() {
  unsubs.forEach((f) => f());
  unsubs = [];
  if (timer) clearTimeout(timer);
  timer = null;
  uid = null;
  setState({ ready: false, config: null });
}

function schedulePublish() {
  if (!state.config) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    publish().catch(() => {
      /* hors ligne : republié au prochain changement ou à la prochaine ouverture */
    });
  }, 3000);
}

async function publish() {
  const cfg = state.config;
  if (!cfg) return;
  const content = await buildContent(cfg);
  const snap = await getDoc(shareRef(cfg.id));
  // Lien coupé ou options changées entre-temps : ne rien republier.
  if (!snap.exists() || state.config !== cfg) return;
  if (snap.data().hash === content.hash) return;
  // updateDoc (et non setDoc) : ne peut pas recréer un partage supprimé.
  await updateDoc(shareRef(cfg.id), { ...content, updatedAt: Date.now() });
}

export async function createShare(o: ShareOptions): Promise<void> {
  if (!uid) throw new Error("Connecte-toi d'abord.");
  const id = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const batch = writeBatch(fbStore);
  batch.set(shareRef(id), { ...(await buildContent(o)), owner: uid, updatedAt: Date.now() });
  batch.set(configRef(uid), { ...o, id });
  await batch.commit();
}

/** Change les options : la page publique est réécrite en même temps. */
export async function updateShare(o: ShareOptions): Promise<void> {
  if (!uid || !state.config) return;
  const { id } = state.config;
  const batch = writeBatch(fbStore);
  batch.update(shareRef(id), { ...(await buildContent(o)), updatedAt: Date.now() });
  batch.set(configRef(uid), { ...o, id });
  await batch.commit();
}

/** Coupe le lien : la copie publique est supprimée. */
export async function revokeShare(): Promise<void> {
  if (!uid || !state.config) return;
  const batch = writeBatch(fbStore);
  batch.delete(shareRef(state.config.id));
  batch.delete(configRef(uid));
  await batch.commit();
}

export function shareUrl(id: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}pokemon/#/vue/${id}`;
}

/** Lecture publique d'un partage (sans connexion). null = lien coupé/inconnu. */
export async function fetchShare(id: string): Promise<PublicShare | null> {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  const snap = await getDoc(shareRef(id));
  return snap.exists() ? (snap.data() as PublicShare) : null;
}
