/**
 * Quêtes solo à plusieurs et scènes de groupe à rejoindre (mise à jour 5 du web : src/ui/InviterQuete.svelte,
 * src/ui/Invitations.svelte et le bandeau « Rejoindre la scène »).
 *  - lancer une quête solo : seul, avec tout le groupe présent, ou avec certains joueurs ;
 *  - invité : Accepter / Refuser ; lanceur : qui a répondu, « Commencer sans attendre » après 20 secondes ;
 *  - la quête reste celle du lanceur ; ses invités gagnent l'XP, l'or et le butin des combats.
 */
import { CONTENU } from "shared/donnees";
import { herosDeScene, invitablesQuete, occupationHeros, queteInvitable, type SceneDef } from "shared/moteur";
import { affichage } from "../local";
import { agir, jeu, monHeros } from "../partie";
import { bouton, carte, COULEURS, esc, ligne, texte } from "./kit";
import { tr, trMoteur, trf } from "shared/langue";

const ATTENTE = 20;
/** Quand j'ai envoyé mon invitation (pour « Commencer sans attendre »). */
const minuterie = { cle: "", depuis: 0 };

function pseudo(herosId: string): string {
	const h = jeu.etat!.heros[herosId];
	return esc(jeu.etat!.joueurs[h.joueurId]?.pseudo ?? h.nom);
}

/** Lance une scène ; pour une quête solo, demande d'abord avec qui partir s'il y a quelqu'un d'autre dans le groupe. */
export function lancerScene(s: SceneDef, redessiner: () => void) {
	const h = monHeros()!;
	if (queteInvitable(CONTENU, s) && invitablesQuete(jeu.etat!, h.id).size() > 0) {
		affichage.inviter = { scene: s.id, coches: [] };
		redessiner();
		return;
	}
	agir({ type: "lancer_scene", scene: s.id });
}

/** « Avec qui partez-vous ? » : affichée dans le panneau latéral à la place du lieu. Renvoie vrai si elle est ouverte. */
export function vueInviter(parent: Frame, redessiner: () => void): boolean {
	const demande = affichage.inviter;
	if (!demande) return false;
	const etat = jeu.etat!;
	const h = monHeros()!;
	const scene = CONTENU.scenes[demande.scene];
	const liste = invitablesQuete(etat, h.id);
	const libres = liste.filter((x) => x.raison === undefined).map((x) => x.heros);
	const coches = demande.coches.filter((x) => libres.includes(x));
	const fermer = () => {
		affichage.inviter = undefined;
		redessiner();
	};
	const inviter = (invites: string[]) => {
		if (agir({ type: "inviter_quete", scene: scene.id, invites })) affichage.inviter = undefined;
	};
	const c = carte(parent, scene.titre);
	texte(c, tr("Avec qui pars-tu ? La quête reste la tienne ; ceux qui t'accompagnent gagnent l'XP, l'or et le butin des combats."), 15);
	bouton(c, tr("Partir sans les autres"), () => {
		if (agir({ type: "lancer_scene", scene: scene.id })) affichage.inviter = undefined;
	}, { principal: libres.size() === 0, largeur: new UDim(1, 0), hauteur: 40 });
	bouton(c, trf("Inviter tout le groupe présent ({n})", { n: libres.size() }), () => inviter(libres), { actif: libres.size() > 0, principal: libres.size() > 0, largeur: new UDim(1, 0), hauteur: 40 });
	texte(c, tr("Ou choisis certains joueurs :"), 14, { couleur: COULEURS.texte2 });
	for (const x of liste) {
		const l = ligne(c, 8);
		const coche = coches.includes(x.heros);
		bouton(l, `${coche ? "☑" : "☐"} ${pseudo(x.heros)}`, () => {
			demande.coches = coche ? coches.filter((y) => y !== x.heros) : [...coches, x.heros];
			redessiner();
		}, { actif: x.raison === undefined, choisi: coche, hauteur: 36, taille: 14 });
		if (x.raison !== undefined) texte(l, trMoteur(x.raison), 13, { couleur: COULEURS.texte2, largeur: new UDim(0, 220) });
	}
	const l = ligne(c, 8);
	bouton(l, trf("Inviter ({n})", { n: coches.size() }), () => inviter(coches), { actif: coches.size() > 0, principal: coches.size() > 0, hauteur: 36 });
	bouton(l, tr("Annuler"), fermer, { hauteur: 36 });
	return true;
}

/** Dans la barre du haut : invitation reçue, invitation envoyée, scène de groupe commencée sans moi. */
export function bandeauxQuetes(parent: Instance, redessiner: () => void) {
	const etat = jeu.etat!;
	const h = monHeros()!;
	for (const [, inv] of pairs(etat.invitations ?? {})) {
		if (!inv.invites.includes(h.id) || inv.reponses[h.id] !== undefined) continue;
		const l = ligne(parent, 8);
		texte(l, trf("📜 <b>{pseudo}</b> t'invite à l'accompagner : <b>« {titre} »</b>. C'est sa quête : les choix lui reviennent.", { pseudo: pseudo(inv.lanceur), titre: CONTENU.scenes[inv.scene].titre }), 15, { largeur: new UDim(1, -230), couleur: COULEURS.or });
		bouton(l, tr("Accepter"), () => agir({ type: "repondre_invitation", lanceur: inv.lanceur, accepte: true }), { principal: true, hauteur: 30, taille: 14 });
		bouton(l, tr("Refuser"), () => agir({ type: "repondre_invitation", lanceur: inv.lanceur, accepte: false }), { hauteur: 30, taille: 14 });
	}
	const envoyee = etat.invitations?.[h.id];
	if (envoyee) {
		const cle = `${jeu.code}:${envoyee.scene}`;
		if (minuterie.cle !== cle) {
			minuterie.cle = cle;
			minuterie.depuis = os.clock();
			task.delay(ATTENTE + 0.1, redessiner);
		}
		const reponses = envoyee.invites.map((id) => {
			const r = envoyee.reponses[id];
			return `${pseudo(id)} : ${r === undefined ? tr("réfléchit…") : r ? tr("accepte ✔") : tr("refuse")}`;
		});
		const l = ligne(parent, 8);
		texte(l, trf("📜 « {titre} » — {reponses}", { titre: CONTENU.scenes[envoyee.scene].titre, reponses: reponses.join(", ") }), 15, { largeur: new UDim(1, -330) });
		bouton(l, tr("Commencer sans attendre"), () => agir({ type: "demarrer_quete" }), { actif: os.clock() - minuterie.depuis >= ATTENTE, hauteur: 30, taille: 14 });
		bouton(l, tr("Annuler"), () => agir({ type: "annuler_invitation" }), { hauteur: 30, taille: 14 });
	} else minuterie.cle = "";
	// scène de groupe commencée sans moi : je la rejoins quand je suis libre
	const sg = etat.scenes.groupe;
	if (sg && sg.noeud !== "__fin__" && !herosDeScene(etat, "groupe").includes(h.id)) {
		const raison = occupationHeros(etat, h.id, "groupe") ?? (etat.combats.groupe ? "le groupe est en combat" : undefined);
		const l = ligne(parent, 8);
		const titre = CONTENU.scenes[sg.sceneId].titre;
		if (raison !== undefined) texte(l, trf("👥 Le groupe joue « {titre} ». Tu pourras le rejoindre ensuite ({raison}).", { titre, raison: raison === "le groupe est en combat" ? tr("le groupe est en combat") : trMoteur(raison) }), 15, { largeur: new UDim(1, 0), couleur: COULEURS.or });
		else {
			texte(l, trf("👥 Le groupe joue « {titre} ».", { titre }), 15, { largeur: new UDim(1, -210), couleur: COULEURS.or });
			bouton(l, tr("Rejoindre la scène"), () => agir({ type: "rejoindre_scene", cle: "groupe" }), { principal: true, hauteur: 30, taille: 14 });
		}
	}
}
