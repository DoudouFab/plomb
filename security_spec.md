# PlombPlan — Spécification de sécurité Firestore (Phase 0)

## 1. Invariants de données

1. **Isolation propriétaire stricte (`users/{userId}`)** : Un utilisateur authentifié et vérifié (`email_verified == true`) ne peut lire, créer, modifier ou supprimer que son propre pointeur `lastProjectId`. Aucun autre utilisateur n'y a accès (`list` interdit).
2. **Isolation projets (`users/{userId}/projects/{projectId}`)** : Chaque projet appartient exclusivement à `userId`. `ownerId` est immuable après création et doit correspondre à `request.auth.uid` et au segment de chemin `{userId}`.
3. **Validation de schéma stricte** : Toutes les créations imposent `hasAll` + `hasOnly`, toutes les mises à jour imposent `isValidProjectDoc` + `affectedKeys().hasOnly(...)`. Aucune chaîne JSON sérialisée, aucun tableau non borné.
4. **Intégrité temporelle** : `createdAt` et `updatedAt` sont imposés à `request.time`; `createdAt` est immuable à la mise à jour.
5. **Quota minimal** : Aucun `get()`/`exists()` superflu dans `allow list`; la contrainte s'appuie directement sur `resource.data.ownerId == request.auth.uid` et le segment parent `{userId}`.

## 2. Les 12 charges utiles hostiles (« Dirty Dozen »)

1. **Usurpation d'identité (`create` projet)** : `ownerId: "autre_uid"` sur `/users/alice/projects/p1` → `PERMISSION_DENIED`.
2. **Lecture cross-user (`get` meta)** : `bob` tente de lire `/users/alice` → `PERMISSION_DENIED`.
3. **Listing cross-user (`list` projets)** : `bob` tente de lister `/users/alice/projects` → `PERMISSION_DENIED`.
4. **Shadow field (`create` projet)** : ajout de `isAdmin: true` dans `/users/alice/projects/p1` → `PERMISSION_DENIED`.
5. **Shadow update (`update` projet)** : ajout de `role: "superadmin"` dans un `update` → `PERMISSION_DENIED`.
6. **Modification de `ownerId` (`update` projet)** : `ownerId` changé de `"alice"` à `"bob"` → `PERMISSION_DENIED`.
7. **Modification de `createdAt` (`update` projet)** : `createdAt` modifié → `PERMISSION_DENIED`.
8. **Horodatage falsifié (`create`/`update`)** : `updatedAt: Timestamp.fromMillis(0)` au lieu de `request.time` → `PERMISSION_DENIED`.
9. **ID empoisonné (`create` projet)** : `projectId` contenant `../` ou > 128 caractères → `PERMISSION_DENIED`.
10. **Déni de portefeuille (`create` projet)** : `schemaElements` avec > 1000 éléments ou `name` > 120 caractères → `PERMISSION_DENIED`.
11. **Type invalide sur `projectData` (`update`)** : `projectData: "string_json"` ou clé inconnue dans `projectData` → `PERMISSION_DENIED`.
12. **Compte non vérifié (`create`/`update`)** : jeton avec `email_verified: false` → `PERMISSION_DENIED`.
