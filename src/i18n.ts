import { Locale } from './types';

export interface TranslationStrings {
  dir: 'ltr' | 'rtl';
  langName: string;
  spin: string;
  spinning: string;
  inputPlaceholder: string;
  add: string;
  entries: string;
  eliminated: string;
  bulkPlaceholder: string;
  applyList: string;
  shuffle: string;
  clearAll: string;
  restoreAll: string;
  restore: string;
  removeEntry: string;
  hideDock: string;
  showDock: string;
  mute: string;
  unmute: string;
  roundPrefix: string;
  selectedLabel: string;
  finalChampionLabel: string;
  removeAndContinue: string;
  placeInBracket: string;
  keepName: string;
  resetSession: string;
  needMoreEntries: string;
  emptyEntries: string;
  noEliminatedYet: string;
  remainingShort: string;
  clickToSpinHint: string;
  // Tournament & Top Navigation + Settings Menu
  tournamentName: string;
  tournamentEdition: string;
  tournamentFullTitle: string;
  settings: string;
  languageLabel: string;
  soundLabel: string;
  soundOn: string;
  soundOff: string;
  bgMusicLabel: string;
  bgMusicOn: string;
  bgMusicOff: string;
  bgMusicTrackTitle: string;
  bgMusicFullHint: string;
  bgMusicHidePlayer: string;
  wheelCountLabel: string;
  participants: string;
  bracketNav: string;
  rouletteNav: string;
  ownerLogin: string;
  ownerMode: string;
  readOnlyMode: string;
  signOut: string;
  // Bracket labels & Responsive View Modes
  participantsHeading: string;
  winnerHeading: string;
  arenaTitle: string;
  arenaSubtitle: string;
  matchLabel: string;
  leftWing: string;
  rightWing: string;
  finalists: string;
  awaitingOpponent: string;
  bracketFull: string;
  poolCapReached: string;
  ownerAdvanceHint: string;
  visitorReadOnlyHint: string;
  resetBracket: string;
  confirmResetBracket: string;
  cancel: string;
  zoomFit: string;
  resetViewLabel: string;
  panZoomHint: string;
  bracketTreeView: string;
  bracketRoundView: string;
  roundOf64: string;
  roundOf32: string;
  roundOf16: string;
  quarterfinals: string;
  semifinals: string;
  grandFinal: string;
  // Participants directory modal
  participantsTitle: string;
  participantsSubtitle: string;
  searchParticipants: string;
  noParticipantsYet: string;
  drawOrderCol: string;
  participantCol: string;
  matchupCol: string;
  opponentCol: string;
  statusCol: string;
  statusChampion: string;
  statusAdvanced: string;
  statusAwaiting: string;
  statusPaired: string;
  close: string;
  // Owner Auth Modal
  ownerAuthTitle: string;
  ownerAuthSubtitle: string;
  emailOrUserLabel: string;
  emailOrUserPlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  signInBtn: string;
  createOwnerBtn: string;
  orDivider: string;
  googleSignInBtn: string;
  switchToCreate: string;
  switchToSignIn: string;
  authOwnerOnlyWarning: string;
  authUnverifiedEmail: string;
  resendVerification: string;
  verificationSent: string;
  authEmailDisabledHint: string;
  authInvalidCredentials: string;
  authGenericError: string;
  ownerControlPrompt: string;
  unlockToControl: string;
  placingIntoMatch: string;
  vsLabel: string;
  // Smart Draw & Seeding System
  smartDrawNav: string;
  smartDrawTitle: string;
  smartDrawSubtitle: string;
  phaseRanking: string;
  phaseCommitted: string;
  phaseCompleted: string;
  phaseCertified: string;
  tabRanking: string;
  tabDrawArena: string;
  tabFairPlay: string;
  tabHistory: string;
  potLabel: string;
  eliteTierLabel: string;
  strongTierLabel: string;
  competitiveTierLabel: string;
  standardTierLabel: string;
  powerRankLabel: string;
  fillSample64: string;
  paste64Names: string;
  applyRoster64: string;
  rosterValidBadge: string;
  rosterMissingBadge: string;
  rosterDuplicatesError: string;
  lockAndCommitSeed: string;
  drawNextInPot: string;
  spinGroupRoulette: string;
  rouletteSpinningStatus: string;
  rouletteLockedMsg: string;
  rouletteRevealedGroup: string;
  availableGroupsLabel: string;
  completedGroupsLabel: string;
  groupLabel: string;
  rankSumLabel: string;
  avgRankLabel: string;
  topSeedLabel: string;
  topFourLabel: string;
  balanceScoreLabel: string;
  spreadLabel: string;
  idealSumLabel: string;
  sha256CommitmentLabel: string;
  revealedSeedLabel: string;
  seedSealedHint: string;
  verifyIntegrityBtn: string;
  integrityVerifiedMsg: string;
  integrityFailedMsg: string;
  certifyAndPublishBtn: string;
  redrawBtn: string;
  redrawReasonPlaceholder: string;
  confirmRedrawBtn: string;
  adminUnlockBtn: string;
  unlockReasonPlaceholder: string;
  confirmUnlockBtn: string;
  auditLogTitle: string;
  drawHistoryEmpty: string;
  sequenceCol: string;
  timeCol: string;
  actionCommit: string;
  actionRedraw: string;
  actionCertify: string;
  actionUnlock: string;
  allPotsViewLabel: string;
  activePotOnlyLabel: string;
  activePotNowLabel: string;
  potLockedHint: string;
  exact8PerPotHint: string;
  importFromUpperBowl: string;
  powerStrengthLabel: string;
  autoRankOption: string;
  customRankLabel: string;
  potLeaderBadgeHint: string;
  duplicateNameBlocked: string;
  startSeededDrawBtn: string;
  leftWingProtected: string;
  rightWingProtected: string;
  normalTierShort: string;
  tierFullBlocked: string;
  pot1TierHint: string;
  pot2TierHint: string;
  pot3TierHint: string;
  normalPotsHint: string;
  potEmptyLabel: string;
  potEmptySwitchedLabel: string;
  spinBusyNotice: string;
}

export const TRANSLATIONS: Record<Locale, TranslationStrings> = {
  en: {
    dir: 'ltr',
    langName: 'EN',
    spin: 'Draw Participant',
    spinning: 'Drawing...',
    inputPlaceholder: 'Type a name and press Enter...',
    add: 'Add',
    entries: 'Entries',
    eliminated: 'Removed',
    bulkPlaceholder: 'Paste names (one per line, up to 64)...',
    applyList: 'Update Bowl',
    shuffle: 'Shuffle',
    clearAll: 'Clear',
    restoreAll: 'Restore All',
    restore: 'Restore',
    removeEntry: 'Remove',
    hideDock: 'Hide Bar',
    showDock: 'Controls',
    mute: 'Mute',
    unmute: 'Unmute',
    roundPrefix: 'Draw',
    selectedLabel: 'Selected Competitor',
    finalChampionLabel: 'Final Remaining',
    removeAndContinue: 'Remove & Continue',
    placeInBracket: 'Place in Bracket',
    keepName: 'Return to Bowl',
    resetSession: 'Reset Draw',
    needMoreEntries: 'Add at least 1 name to draw',
    emptyEntries: 'No names yet — add entries below to fill the bowl.',
    noEliminatedYet: 'Drawn competitors will appear here.',
    remainingShort: 'in bowl',
    clickToSpinHint: 'Click crystal bowl or press Space',
    tournamentName: 'Ramadan Champions League',
    tournamentEdition: '5th Edition',
    tournamentFullTitle: 'Ramadan Champions League · 5th Edition',
    settings: 'Settings',
    languageLabel: 'Language',
    soundLabel: 'Sound Effects',
    soundOn: 'Active',
    soundOff: 'Muted',
    bgMusicLabel: 'Background Music',
    bgMusicOn: 'Looping',
    bgMusicOff: 'Paused',
    bgMusicTrackTitle: 'Bounce — Rema',
    bgMusicFullHint: 'Full track plays & loops continuously when signed into Spotify.',
    bgMusicHidePlayer: 'Minimize to background',
    wheelCountLabel: 'Wheel Pool',
    participants: 'Participants',
    bracketNav: '64 Bracket',
    rouletteNav: 'Roulette',
    ownerLogin: 'Owner Login',
    ownerMode: 'Owner Active',
    readOnlyMode: 'Read-Only',
    signOut: 'Sign Out',
    participantsHeading: 'PARTICIPANTS',
    winnerHeading: 'WINNER',
    arenaTitle: 'Ramadan Champions League · 5th Edition',
    arenaSubtitle: 'Consecutive spins are paired together and distributed randomly across the 32 opening duels.',
    matchLabel: 'Match',
    leftWing: 'Left Bracket',
    rightWing: 'Right Bracket',
    finalists: 'Grand Final',
    awaitingOpponent: 'Awaiting Opponent',
    bracketFull: 'All 64 seats are filled.',
    poolCapReached: 'Maximum 64 entries allowed on the wheel.',
    ownerAdvanceHint: 'Tap any filled competitor to advance them to the next round.',
    visitorReadOnlyHint: 'Public live view · Only the verified owner can edit or advance matches.',
    resetBracket: 'Reset Bracket',
    confirmResetBracket: 'Confirm Reset',
    cancel: 'Cancel',
    zoomFit: 'Zoom',
    resetViewLabel: 'Fit All',
    panZoomHint: 'Drag to pan · Double-click or Ctrl+Scroll to zoom',
    bracketTreeView: 'Full Tree',
    bracketRoundView: 'Rounds',
    roundOf64: 'Round of 64',
    roundOf32: 'Round of 32',
    roundOf16: 'Round of 16',
    quarterfinals: 'Quarterfinals',
    semifinals: 'Semifinals',
    grandFinal: 'Final',
    participantsTitle: 'Registered Participants',
    participantsSubtitle: 'Permanently saved draw roster · Public read-only view',
    searchParticipants: 'Search by name or match #...',
    noParticipantsYet: 'No participants have been placed in the bracket yet.',
    drawOrderCol: '#',
    participantCol: 'Participant',
    matchupCol: 'Match',
    opponentCol: 'Opponent',
    statusCol: 'Status',
    statusChampion: 'Champion',
    statusAdvanced: 'Advanced',
    statusAwaiting: 'Awaiting',
    statusPaired: 'Paired',
    close: 'Close',
    ownerAuthTitle: 'Owner Access',
    ownerAuthSubtitle: 'Sign in with your owner username and password to manage participants, spin the draw, and keep all data saved permanently.',
    emailOrUserLabel: 'Username',
    emailOrUserPlaceholder: 'Enter owner username',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter password',
    signInBtn: 'Sign In',
    createOwnerBtn: 'Create Owner Account',
    orDivider: 'or',
    googleSignInBtn: '',
    switchToCreate: 'First time? Create owner credentials',
    switchToSignIn: 'Already configured? Sign in instead',
    authOwnerOnlyWarning: 'Owner authentication is required to modify participants or run the draw.',
    authUnverifiedEmail: '',
    resendVerification: '',
    verificationSent: '',
    authEmailDisabledHint: '',
    authInvalidCredentials: 'Invalid username or password.',
    authGenericError: 'Authentication failed. Please try again.',
    ownerControlPrompt: 'Read-only spectator view',
    unlockToControl: 'Owner Login',
    placingIntoMatch: 'Placing into Match',
    vsLabel: 'VS',
    smartDrawNav: 'Smart Draw',
    smartDrawTitle: 'Smart Seeding & Balanced 64-Draw System',
    smartDrawSubtitle: 'Power Ranking #1–#64 · 8 Seeding Pots · Individual Group Roulette (A–H) · SHA-256 Verifiable Fairness',
    phaseRanking: 'Power Ranking Setup',
    phaseCommitted: 'Live Pot Draw',
    phaseCompleted: 'Draw Complete',
    phaseCertified: 'Certified & Locked',
    tabRanking: '1. Power Ranking (64)',
    tabDrawArena: '2. Pots & Group Roulette',
    tabFairPlay: '3. Balance & SHA-256',
    tabHistory: '4. Draw History',
    potLabel: 'Pot',
    eliteTierLabel: 'RANK 1 · All 8 Group Leaders',
    strongTierLabel: 'RANK 2 · Strong Tier',
    competitiveTierLabel: 'RANK 3 · Competitive Tier',
    standardTierLabel: 'Normal',
    powerRankLabel: 'Rank',
    fillSample64: 'Auto-Fill 64 Teams',
    paste64Names: 'Paste up to 64 names (ordered #1 strongest to #64)...',
    applyRoster64: 'Apply Ranked List',
    rosterValidBadge: '64 / 64 Unique Ranked',
    rosterMissingBadge: 'Remaining required',
    rosterDuplicatesError: 'Duplicate names found',
    lockAndCommitSeed: 'Commit SHA-256 Seed & Start Draw',
    drawNextInPot: 'Draw Next in Pot',
    spinGroupRoulette: 'Spin Roulette',
    rouletteSpinningStatus: 'Selecting Group...',
    rouletteLockedMsg: 'Locked during spin · Result reveals after full stop',
    rouletteRevealedGroup: 'Assigned to Group',
    availableGroupsLabel: 'Eligible Groups',
    completedGroupsLabel: 'Full in Current Pot',
    groupLabel: 'Group',
    rankSumLabel: 'Rank Sum',
    avgRankLabel: 'Avg Rank',
    topSeedLabel: 'Top Seed',
    topFourLabel: 'Top 4 Sum',
    balanceScoreLabel: 'Balance Score',
    spreadLabel: 'Max–Min Spread',
    idealSumLabel: 'Target Ideal Sum',
    sha256CommitmentLabel: 'Pre-Draw SHA-256 Commitment',
    revealedSeedLabel: 'Revealed Cryptographic Seed',
    seedSealedHint: 'Seed remains sealed until all 64 draws complete',
    verifyIntegrityBtn: 'Verify SHA-256 & Replay',
    integrityVerifiedMsg: 'Verified ✓ Matches Pre-Draw SHA-256 Commitment & Deterministic Solver',
    integrityFailedMsg: 'Verification mismatch detected',
    certifyAndPublishBtn: 'Certify & Publish to 64-Bracket',
    redrawBtn: 'Re-Draw (Pre-Certification)',
    redrawReasonPlaceholder: 'Enter mandatory audit reason for re-draw...',
    confirmRedrawBtn: 'Confirm Audited Re-Draw',
    adminUnlockBtn: 'Admin Unlock',
    unlockReasonPlaceholder: 'Enter mandatory administrative unlock reason...',
    confirmUnlockBtn: 'Log & Unlock',
    auditLogTitle: 'Immutable Audit Trail',
    drawHistoryEmpty: 'No pot draws recorded yet.',
    sequenceCol: '#',
    timeCol: 'Time',
    actionCommit: 'Seed Committed',
    actionRedraw: 'Audited Re-Draw',
    actionCertify: 'Results Certified',
    actionUnlock: 'Admin Unlock',
    allPotsViewLabel: 'All 8 Pots (1–8)',
    activePotOnlyLabel: 'Focus Active Pot',
    activePotNowLabel: 'Active Draw Pot',
    potLockedHint: 'Unlocks after previous pot completes',
    exact8PerPotHint: 'Exact 8 participants per pot',
    importFromUpperBowl: 'Import from Upper Bowl',
    powerStrengthLabel: 'Power Strength',
    autoRankOption: 'Auto',
    customRankLabel: 'Rank',
    potLeaderBadgeHint: 'Pot 1 · Separated Group Leader',
    duplicateNameBlocked: 'Duplicate name — participant already registered.',
    startSeededDrawBtn: 'Commit & Start Draw',
    leftWingProtected: 'Left Wing (A–D)',
    rightWingProtected: 'Right Wing (E–H)',
    normalTierShort: 'Normal',
    tierFullBlocked: 'This rank tier is already full.',
    pot1TierHint: 'Pot 1 · All RANK 1',
    pot2TierHint: 'Pot 2 · All RANK 2',
    pot3TierHint: 'Pot 3 · All RANK 3',
    normalPotsHint: 'Pots 4–8 · Normal',
    potEmptyLabel: 'Empty pot',
    potEmptySwitchedLabel: 'Selected pot is empty — switched to Pot',
    spinBusyNotice: 'Confirm or close the current winner card first.',
  },
  fr: {
    dir: 'ltr',
    langName: 'FR',
    spin: 'Tirer au Sort',
    spinning: 'Tirage...',
    inputPlaceholder: 'Écrivez un nom puis Entrée...',
    add: 'Ajouter',
    entries: 'Liste',
    eliminated: 'Tirés',
    bulkPlaceholder: 'Collez des noms (un par ligne, max 64)...',
    applyList: 'Mettre à jour',
    shuffle: 'Mélanger',
    clearAll: 'Vider',
    restoreAll: 'Tout restaurer',
    restore: 'Restaurer',
    removeEntry: 'Supprimer',
    hideDock: 'Masquer',
    showDock: 'Contrôles',
    mute: 'Couper le son',
    unmute: 'Activer le son',
    roundPrefix: 'Tirage',
    selectedLabel: 'Participant Sélectionné',
    finalChampionLabel: 'Dernier Restant',
    removeAndContinue: 'Retirer et continuer',
    placeInBracket: 'Placer au Tableau',
    keepName: 'Remettre dans le bol',
    resetSession: 'Réinitialiser',
    needMoreEntries: 'Ajoutez au moins 1 nom pour tirer',
    emptyEntries: 'Aucun nom — ajoutez des participants ci-dessous.',
    noEliminatedYet: 'Les participants tirés apparaîtront ici.',
    remainingShort: 'dans le bol',
    clickToSpinHint: 'Cliquez le bol ou Espace',
    tournamentName: 'Ligue des Champions du Ramadan',
    tournamentEdition: '5e Édition',
    tournamentFullTitle: 'Ligue des Champions du Ramadan · 5e Édition',
    settings: 'Paramètres',
    languageLabel: 'Langue',
    soundLabel: 'Effets Sonores',
    soundOn: 'Actif',
    soundOff: 'Muet',
    bgMusicLabel: 'Musique de Fond',
    bgMusicOn: 'En boucle',
    bgMusicOff: 'En pause',
    bgMusicTrackTitle: 'Bounce — Rema',
    bgMusicFullHint: 'Le titre complet joue en boucle continue avec votre session Spotify.',
    bgMusicHidePlayer: 'Réduire en arrière-plan',
    wheelCountLabel: 'Roue',
    participants: 'Participants',
    bracketNav: 'Tableau 64',
    rouletteNav: 'Roulette',
    ownerLogin: 'Connexion Propriétaire',
    ownerMode: 'Propriétaire Actif',
    readOnlyMode: 'Lecture seule',
    signOut: 'Déconnexion',
    participantsHeading: 'PARTICIPANTS',
    winnerHeading: 'VAINQUEUR',
    arenaTitle: 'Ligue des Champions du Ramadan · 5e Édition',
    arenaSubtitle: 'Les tirages consécutifs s’affrontent et sont placés aléatoirement dans les 32 duels.',
    matchLabel: 'Duel',
    leftWing: 'Tableau Gauche',
    rightWing: 'Tableau Droit',
    finalists: 'Grande Finale',
    awaitingOpponent: 'En attente d’adversaire',
    bracketFull: 'Les 64 places sont occupées.',
    poolCapReached: 'Maximum de 64 participants sur la roue.',
    ownerAdvanceHint: 'Cliquez sur un participant pour le qualifier au tour suivant.',
    visitorReadOnlyHint: 'Vue publique en direct · Seul le propriétaire vérifié peut modifier le tableau.',
    resetBracket: 'Réinitialiser',
    confirmResetBracket: 'Confirmer',
    cancel: 'Annuler',
    zoomFit: 'Zoom',
    resetViewLabel: 'Tout voir',
    panZoomHint: 'Glisser pour déplacer · Double-clic ou Ctrl+Molette pour zoomer',
    bracketTreeView: 'Arbre Complet',
    bracketRoundView: 'Tours',
    roundOf64: '32es de finale',
    roundOf32: '16es de finale',
    roundOf16: '8es de finale',
    quarterfinals: 'Quarts',
    semifinals: 'Demi-finales',
    grandFinal: 'Finale',
    participantsTitle: 'Participants Enregistrés',
    participantsSubtitle: 'Liste sauvegardée en permanence · Lecture seule pour le public',
    searchParticipants: 'Rechercher un nom ou un duel #...',
    noParticipantsYet: 'Aucun participant n’a encore été placé dans le tableau.',
    drawOrderCol: '#',
    participantCol: 'Participant',
    matchupCol: 'Duel',
    opponentCol: 'Adversaire',
    statusCol: 'Statut',
    statusChampion: 'Champion',
    statusAdvanced: 'Qualifié',
    statusAwaiting: 'En attente',
    statusPaired: 'Apparié',
    close: 'Fermer',
    ownerAuthTitle: 'Accès Propriétaire',
    ownerAuthSubtitle: 'Connectez-vous avec votre nom d’utilisateur et mot de passe pour gérer les participants, lancer le tirage et conserver les données.',
    emailOrUserLabel: 'Nom d’utilisateur',
    emailOrUserPlaceholder: 'Entrez votre nom d’utilisateur',
    passwordLabel: 'Mot de passe',
    passwordPlaceholder: 'Entrez le mot de passe',
    signInBtn: 'Connexion',
    createOwnerBtn: 'Créer le compte propriétaire',
    orDivider: 'ou',
    googleSignInBtn: '',
    switchToCreate: 'Première visite ? Créer les identifiants',
    switchToSignIn: 'Déjà configuré ? Se connecter',
    authOwnerOnlyWarning: 'Connexion propriétaire requise pour modifier les participants ou le tirage.',
    authUnverifiedEmail: '',
    resendVerification: '',
    verificationSent: '',
    authEmailDisabledHint: '',
    authInvalidCredentials: 'Nom d’utilisateur ou mot de passe incorrect.',
    authGenericError: 'Échec de connexion. Veuillez réessayer.',
    ownerControlPrompt: 'Mode spectateur en lecture seule',
    unlockToControl: 'Accès Propriétaire',
    placingIntoMatch: 'Placement dans le Duel',
    vsLabel: 'VS',
    smartDrawNav: 'Tirage Intelligent',
    smartDrawTitle: 'Système de Tirage & Classement Intelligent (64)',
    smartDrawSubtitle: 'Classement #1–#64 · 8 Chapeaux · Roulette Individuelle (A–H) · Équité SHA-256',
    phaseRanking: 'Classement des Forces',
    phaseCommitted: 'Tirage par Chapeau',
    phaseCompleted: 'Tirage Terminé',
    phaseCertified: 'Certifié & Verrouillé',
    tabRanking: '1. Classement (64)',
    tabDrawArena: '2. Chapeaux & Roulette',
    tabFairPlay: '3. Équilibre & SHA-256',
    tabHistory: '4. Historique',
    potLabel: 'Chapeau',
    eliteTierLabel: 'RANK 1 · 8 Têtes de Série',
    strongTierLabel: 'RANK 2 · Niveau Fort',
    competitiveTierLabel: 'RANK 3 · Compétitif',
    standardTierLabel: 'Normal',
    powerRankLabel: 'Rang',
    fillSample64: 'Remplir 64 Équipes Test',
    paste64Names: 'Collez jusqu’à 64 noms (du #1 le plus fort au #64)...',
    applyRoster64: 'Appliquer la Liste',
    rosterValidBadge: '64 / 64 Uniques Classés',
    rosterMissingBadge: 'Places manquantes',
    rosterDuplicatesError: 'Noms en double détectés',
    lockAndCommitSeed: 'Sceller SHA-256 & Lancer le Tirage',
    drawNextInPot: 'Tirer le Suivant du Chapeau',
    spinGroupRoulette: 'Lancer Roulette',
    rouletteSpinningStatus: 'Sélection du Groupe...',
    rouletteLockedMsg: 'Verrouillé pendant la rotation · Résultat à l’arrêt complet',
    rouletteRevealedGroup: 'Affecté au Groupe',
    availableGroupsLabel: 'Groupes Éligibles',
    completedGroupsLabel: 'Complets pour ce Chapeau',
    groupLabel: 'Groupe',
    rankSumLabel: 'Somme Rangs',
    avgRankLabel: 'Rang Moy.',
    topSeedLabel: 'Tête de Série',
    topFourLabel: 'Top 4',
    balanceScoreLabel: 'Score d’Équilibre',
    spreadLabel: 'Écart Max–Min',
    idealSumLabel: 'Cible Idéale',
    sha256CommitmentLabel: 'Empreinte SHA-256 Pré-Tirage',
    revealedSeedLabel: 'Graine Cryptographique Révélée',
    seedSealedHint: 'La graine reste scellée jusqu’aux 64 tirages',
    verifyIntegrityBtn: 'Vérifier SHA-256 & Algorithme',
    integrityVerifiedMsg: 'Vérifié ✓ Conforme à l’empreinte SHA-256 et au solveur',
    integrityFailedMsg: 'Écart de vérification détecté',
    certifyAndPublishBtn: 'Certifier & Publier au Tableau 64',
    redrawBtn: 'Refaire le Tirage (Avant Certification)',
    redrawReasonPlaceholder: 'Motif d’audit obligatoire pour refaire le tirage...',
    confirmRedrawBtn: 'Confirmer le Nouveau Tirage',
    adminUnlockBtn: 'Déverrouillage Admin',
    unlockReasonPlaceholder: 'Motif administratif obligatoire...',
    confirmUnlockBtn: 'Journaliser & Déverrouiller',
    auditLogTitle: 'Journal d’Audit Immuable',
    drawHistoryEmpty: 'Aucun tirage enregistré pour le moment.',
    sequenceCol: '#',
    timeCol: 'Heure',
    actionCommit: 'Graine Scellée',
    actionRedraw: 'Re-Tirage Audité',
    actionCertify: 'Résultats Certifiés',
    actionUnlock: 'Déverrouillage Admin',
    allPotsViewLabel: 'Tous les 8 Chapeaux',
    activePotOnlyLabel: 'Chapeau Actif Uniquement',
    activePotNowLabel: 'Tirage Actif',
    potLockedHint: 'Déverrouillé après le chapeau précédent',
    exact8PerPotHint: 'Exactement 8 participants par chapeau',
    importFromUpperBowl: 'Importer du Bol Supérieur',
    powerStrengthLabel: 'Niveau de Force',
    autoRankOption: 'Auto',
    customRankLabel: 'Rang',
    potLeaderBadgeHint: 'Chapeau 1 · Tête de Série Séparée',
    duplicateNameBlocked: 'Nom en double — participant déjà inscrit.',
    startSeededDrawBtn: 'Sceller & Lancer le Tirage',
    leftWingProtected: 'Tableau Gauche (A–D)',
    rightWingProtected: 'Tableau Droit (E–H)',
    normalTierShort: 'Normal',
    tierFullBlocked: 'Cette catégorie est complète.',
    pot1TierHint: 'Chapeau 1 · Tous RANK 1',
    pot2TierHint: 'Chapeau 2 · Tous RANK 2',
    pot3TierHint: 'Chapeau 3 · Tous RANK 3',
    normalPotsHint: 'Chapeaux 4–8 · Normaux',
    potEmptyLabel: 'Pot vide',
    potEmptySwitchedLabel: 'Pot vide — bascule vers le Pot',
    spinBusyNotice: 'Confirmez ou fermez d’abord le nom tiré.',
  },
  ar: {
    dir: 'rtl',
    langName: 'AR',
    spin: 'سحب القرعة',
    spinning: 'جاري السحب...',
    inputPlaceholder: 'اكتب اسما واضغط Enter...',
    add: 'إضافة',
    entries: 'الأسماء',
    eliminated: 'المسحوبون',
    bulkPlaceholder: 'الصق الأسماء هنا (اسم في كل سطر، حتى 64)...',
    applyList: 'تحديث الوعاء',
    shuffle: 'خلط',
    clearAll: 'مسح',
    restoreAll: 'استعادة الكل',
    restore: 'استعادة',
    removeEntry: 'حذف',
    hideDock: 'إخفاء الشريط',
    showDock: 'التحكم',
    mute: 'كتم الصوت',
    unmute: 'تشغيل الصوت',
    roundPrefix: 'السحب',
    selectedLabel: 'المتسابق المختار',
    finalChampionLabel: 'المتبقي الأخير',
    removeAndContinue: 'حذف والمتابعة',
    placeInBracket: 'نقل إلى الجدول',
    keepName: 'إرجاع إلى الوعاء',
    resetSession: 'إعادة الضبط',
    needMoreEntries: 'أضف اسما واحدا على الأقل للسحب',
    emptyEntries: 'لا توجد أسماء بعد — أضف أسماء للبدء.',
    noEliminatedYet: 'ستظهر الأسماء المسحوبة هنا.',
    remainingShort: 'في الوعاء',
    clickToSpinHint: 'اضغط على الوعاء أو مسافة',
    tournamentName: 'بطولة دوري أبطال رمضان',
    tournamentEdition: 'النسخة الخامسة',
    tournamentFullTitle: 'بطولة دوري أبطال رمضان · النسخة الخامسة',
    settings: 'الإعدادات',
    languageLabel: 'اللغة',
    soundLabel: 'المؤثرات الصوتية',
    soundOn: 'مفعل',
    soundOff: 'مكتوم',
    bgMusicLabel: 'موسيقى الخلفية',
    bgMusicOn: 'متكررة',
    bgMusicOff: 'متوقفة',
    bgMusicTrackTitle: 'Bounce — Rema',
    bgMusicFullHint: 'تعمل الأغنية كاملة بشكل متكرر في الخلفية عند تسجيل الدخول في سبوتيفاي.',
    bgMusicHidePlayer: 'إخفاء في الخلفية',
    wheelCountLabel: 'المتبقي في الروليت',
    participants: 'المشاركين',
    bracketNav: 'جدول 64',
    rouletteNav: 'الروليت',
    ownerLogin: 'دخول المالك',
    ownerMode: 'وضع المالك مفعل',
    readOnlyMode: 'للمشاهدة فقط',
    signOut: 'تسجيل الخروج',
    participantsHeading: 'PARTICIPANTS',
    winnerHeading: 'WINNER',
    arenaTitle: 'بطولة دوري أبطال رمضان · النسخة الخامسة',
    arenaSubtitle: 'يتم وضع كل اسمين متتاليين في مواجهة واحدة وتوزيعهما عشوائيا داخل الخانات الـ 64.',
    matchLabel: 'مواجهة',
    leftWing: 'الجناح الأيسر',
    rightWing: 'الجناح الأيمن',
    finalists: 'النهائي الكبير',
    awaitingOpponent: 'بانتظار المنافس',
    bracketFull: 'اكتملت جميع المقاعد الـ 64.',
    poolCapReached: 'الحد الأقصى هو 64 اسما في الروليت.',
    ownerAdvanceHint: 'اضغط على أي مشارك لتصعيده إلى الجولة التالية حتى الكأس.',
    visitorReadOnlyHint: 'عرض مباشر للجميع · المالك المعتمد فقط يمكنه التعديل أو التدوير.',
    resetBracket: 'تصفير الجدول',
    confirmResetBracket: 'تأكيد التصفير',
    cancel: 'إلغاء',
    zoomFit: 'التكبير',
    resetViewLabel: 'عرض الكل',
    panZoomHint: 'اسحب للتحريك · انقر مرتين أو Ctrl+عجلة للتكبير',
    bracketTreeView: 'الشجرة الكاملة',
    bracketRoundView: 'حسب الجولات',
    roundOf64: 'دور الـ 64',
    roundOf32: 'دور الـ 32',
    roundOf16: 'دور الـ 16',
    quarterfinals: 'ربع النهائي',
    semifinals: 'نصف النهائي',
    grandFinal: 'النهائي',
    participantsTitle: 'قائمة المشاركين المسجلين',
    participantsSubtitle: 'بيانات محفوظة دائما في الموقع · متاحة للمشاهدة للجميع',
    searchParticipants: 'ابحث بالاسم أو رقم المواجهة...',
    noParticipantsYet: 'لم يتم توزيع أي مشاركين في الجدول بعد.',
    drawOrderCol: '#',
    participantCol: 'المشارك',
    matchupCol: 'المواجهة',
    opponentCol: 'المنافس',
    statusCol: 'الحالة',
    statusChampion: 'البطل',
    statusAdvanced: 'متأهل',
    statusAwaiting: 'بانتظار خصم',
    statusPaired: 'جاهز',
    close: 'إغلاق',
    ownerAuthTitle: 'دخول المالك',
    ownerAuthSubtitle: 'سجّل الدخول باسم المستخدم وكلمة المرور لإدارة المشاركين وإجراء القرعة مع حفظ جميع البيانات بشكل دائم حتى بعد الخروج.',
    emailOrUserLabel: 'اسم المستخدم',
    emailOrUserPlaceholder: 'أدخل اسم المستخدم',
    passwordLabel: 'كلمة السر',
    passwordPlaceholder: 'أدخل كلمة السر',
    signInBtn: 'تسجيل الدخول',
    createOwnerBtn: 'إنشاء حساب المالك',
    orDivider: 'أو',
    googleSignInBtn: '',
    switchToCreate: 'أول مرة؟ أنشئ حساب المالك الآن',
    switchToSignIn: 'لديك حساب بالفعل؟ تسجيل الدخول',
    authOwnerOnlyWarning: 'مطلوب تسجيل دخول المالك لتعديل المشاركين أو تدوير القرعة.',
    authUnverifiedEmail: '',
    resendVerification: '',
    verificationSent: '',
    authEmailDisabledHint: '',
    authInvalidCredentials: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
    authGenericError: 'تعذر تسجيل الدخول. يرجى المحاولة مرة أخرى.',
    ownerControlPrompt: 'وضع المشاهدة فقط للزوار',
    unlockToControl: 'دخول المالك',
    placingIntoMatch: 'نقل إلى المواجهة',
    vsLabel: 'ضد',
    smartDrawNav: 'القرعة الذكية',
    smartDrawTitle: 'نظام القرعة والتصنيف الذكي (64 مشاركاً)',
    smartDrawSubtitle: 'تصنيف القوة #1–#64 · 8 أوعية متوازنة · روليت فردية للمجموعات (A–H) · توثيق SHA-256',
    phaseRanking: 'إعداد تصنيف القوة',
    phaseCommitted: 'سحب الأوعية النشط',
    phaseCompleted: 'اكتمال السحب (بانتظار الاعتماد)',
    phaseCertified: 'معتمد ومقفل نهائياً',
    tabRanking: '1. تصنيف القوة (64)',
    tabDrawArena: '2. الأوعية والروليت الفردية',
    tabFairPlay: '3. توازن المجموعات و SHA-256',
    tabHistory: '4. سجل القرعة',
    potLabel: 'الوعاء',
    eliteTierLabel: 'RANK 1 · جميعهم تصنيف أول (رؤوس المجموعات)',
    strongTierLabel: 'RANK 2 · جميعهم تصنيف ثاني',
    competitiveTierLabel: 'RANK 3 · جميعهم تصنيف ثالث',
    standardTierLabel: 'عادي',
    powerRankLabel: 'التصنيف',
    fillSample64: 'تعبئة 64 اسماً تجريبياً',
    paste64Names: 'الصق أسماء الـ 64 مشاركاً (من الأقوى #1 إلى #64، اسم في كل سطر)...',
    applyRoster64: 'تطبيق القائمة المصنفة',
    rosterValidBadge: '64 / 64 اسم فريد ومصنف',
    rosterMissingBadge: 'مقاعد متبقية مطلوبة',
    rosterDuplicatesError: 'توجد أسماء مكررة',
    lockAndCommitSeed: 'تثبيت البصمة SHA-256 وبدء القرعة',
    drawNextInPot: 'سحب التالي في الوعاء',
    spinGroupRoulette: 'تدوير الروليت',
    rouletteSpinningStatus: 'جاري اختيار المجموعة...',
    rouletteLockedMsg: 'التحكم مقفل أثناء الدوران · لا تُعلن النتيجة قبل التوقف الكامل',
    rouletteRevealedGroup: 'تم التخصيص في المجموعة',
    availableGroupsLabel: 'المجموعات المتاحة',
    completedGroupsLabel: 'مكتملة في هذا الوعاء',
    groupLabel: 'المجموعة',
    rankSumLabel: 'مجموع الرتب',
    avgRankLabel: 'متوسط الرتبة',
    topSeedLabel: 'رأس المجموعة',
    topFourLabel: 'مجموع الأربعة الأوائل',
    balanceScoreLabel: 'نسبة التوازن',
    spreadLabel: 'الفارق بين الأقوى والأضعف',
    idealSumLabel: 'المجموع المثالي المستهدف',
    sha256CommitmentLabel: 'بصمة الالتزام التشفيرية (SHA-256) قبل السحب',
    revealedSeedLabel: 'البذرة العشوائية المكشوفة بعد السحب',
    seedSealedHint: 'تبقى البذرة سرية ومقفلة حتى انتهاء جميع السحوبات الـ 64',
    verifyIntegrityBtn: 'التحقق من SHA-256 وإعادة تشغيل الخوارزمية',
    integrityVerifiedMsg: 'تم التحقق بنجاح ✓ البصمة تطابق النتائج والخوارزمية المتوازنة 100%',
    integrityFailedMsg: 'تم رصد عدم تطابق في التحقق',
    certifyAndPublishBtn: 'اعتماد النتائج ونشرها في جدول الـ 64',
    redrawBtn: 'إعادة القرعة (قبل الاعتماد)',
    redrawReasonPlaceholder: 'اكتب سبب إعادة القرعة الإلزامي لتسجيله في سجل التدقيق...',
    confirmRedrawBtn: 'تأكيد إعادة القرعة وتوثيق السبب',
    adminUnlockBtn: 'فتح القفل الإداري',
    unlockReasonPlaceholder: 'اكتب السبب الإداري الموثق لفتح الاعتماد...',
    confirmUnlockBtn: 'توثيق وفتح القفل',
    auditLogTitle: 'سجل التدقيق والنزاهة غير القابل للتعديل',
    drawHistoryEmpty: 'لم يتم تسجيل أي سحوبات بعد.',
    sequenceCol: 'التسلسل',
    timeCol: 'الوقت',
    actionCommit: 'تثبيت البذرة التشفيرية',
    actionRedraw: 'إعادة قرعة موثقة',
    actionCertify: 'اعتماد نهائي للقرعة',
    actionUnlock: 'فتح قفل إداري موثق',
    allPotsViewLabel: 'عرض الأوعية الـ 8 كاملة',
    activePotOnlyLabel: 'الوعاء النشط فقط',
    activePotNowLabel: 'الوعاء النشط الآن',
    potLockedHint: 'يفتح تلقائياً بعد اكتمال الوعاء السابق',
    exact8PerPotHint: 'كل وعاء يضم 8 مشاركين بالضبط',
    importFromUpperBowl: 'استيراد من الوعاء العلوي',
    powerStrengthLabel: 'مدى القوة',
    autoRankOption: 'تلقائي',
    customRankLabel: 'الترتيب',
    potLeaderBadgeHint: 'الوعاء 1 · متصدر مجموعة متباعد',
    duplicateNameBlocked: 'هذا الاسم مسجل مسبقاً — يمنع تكرار الأسماء.',
    startSeededDrawBtn: 'اعتماد وبدء القرعة',
    leftWingProtected: 'المسار الأيسر (A–D)',
    rightWingProtected: 'المسار الأيمن (E–H)',
    normalTierShort: 'عادي',
    tierFullBlocked: 'هذا المستوى مكتمل بالكامل.',
    pot1TierHint: 'الوعاء 1 · جميعهم RANK 1',
    pot2TierHint: 'الوعاء 2 · جميعهم RANK 2',
    pot3TierHint: 'الوعاء 3 · جميعهم RANK 3',
    normalPotsHint: 'الأوعية 4–8 · عاديين',
    potEmptyLabel: 'وعاء فارغ',
    potEmptySwitchedLabel: 'الوعاء فارغ — تم الانتقال إلى الوعاء',
    spinBusyNotice: 'أكّد أو أغلق الاسم المسحوب حالياً أولاً.',
  },
};

/**
 * Always formats numbers using Western Arabic digits (0-9),
 * even when the active interface locale is Arabic.
 */
export function formatWesternNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { useGrouping: false }).format(value);
}

/**
 * Detects whether a label contains Arabic script characters for optimal typography rendering.
 */
export function containsArabic(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

export const DEFAULT_STARTER_NAMES: string[] = [];
