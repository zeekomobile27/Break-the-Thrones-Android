# سادة الوادي — اتجاه القرية الاستراتيجية
Approved 29 Dec 2026. Preserve original repository, Firebase project, package, signing key, bilingual Arabic/English, Godot, portrait, no ads and no additional paid services.

## Visual acceptance first
- Third-person player avatar and joystick are replaced by a freely pannable, zoomable and rotatable 3D village view, from near street height to a full overhead overview. Touch buildings to inspect; a future production upgrade changes genuine geometry, not just numbers.
- 100 persistent player plots per village. When capacity is reached, allocate new registrations to another village atomically on the server. Existing four-person room schema **remains unchanged** during this visual stage; no fake online players, purchases, or server data changes.
- Historical Arabic architecture, realistic earth, roofs, markets, cultivated plots, villagers, traders, animals and animated birds. Quality of the inhabitants and fauna requires further asset review. No flat art masquerading as 3D, no placeholder avatars.
- Shared content-addressed textures and shared geometry, distance-based detail and visibility budgets, frame-rate measurements on phone. Maintain size report before any APK; smaller size is a target, not guaranteed.
- Current scene is a **visual review scene**, not the signed app entry point. It contains 100 selectable land parcels, a representative developed neighborhood, market, council courtyard, three visual building levels, ambient residents and distant birds. No local game progress is saved or presented as online. This is to approve visual direction before production integration.

## Gameplay to discuss after visual acceptance
- Own a house and land, expand, build and upgrade shops, farms, workshops, and family property. Daily life and trade tasks; no mass armies.
- Adult family life and marriage with mutual consent, dowry and household progression; residents are simulated characters, not compulsory purchases or player-owned people.
- Heroes/companions may be acquired, with ordinary modest fighters; combat design deferred. Future Google Play Billing only, server validation, no ads.
- Village lord election / weekly coronation. Proposed competition: verified trade, community projects, daily deeds and fair reputation rather than purchase totals; a weekly term with limited responsibilities, mediation of in-game disputes, public order and public projects. Do not give a leader unrestricted power over another real player's assets. Discuss exact rules, voting, appeal and fairness before implementation.
- In-game Arabic/English dialogue and voice acting according to selected language, including NPC residents and trader voices; no paid voice services without approval. Defer full audio work until visual approval.

## Review build
Free GitHub hosted runner on the public repository; workflow renders desktop scene only, no APK, production credentials, server changes or paid runners. Output is actual Godot screenshots, not a generated concept illustration. Phone visual and performance testing remains mandatory after the visual direction is accepted.

## 29 Dec 15:33 — approved layout, realism pass
The owner approved the 100-lot plan and free camera, requesting better realism. This iteration retains every plot coordinate and market position, adds three separately authored house meshes with actual wall openings, arched timber portals, terraces, masonry, exterior stairs, shaded courtyard canopies and a distinct council compound. The continuous regional terrain replaces the stretched old terrain and sharp layered road planes. Market props are shared and resident instances reuse the same character resources. Geometry and textures remain content-addressed; the raw generated world set is not APK size. Arabic and English button labels now switch individually with the selected language. Real-engine PNG captures and a silent orbit clip are review evidence, not a phone-performance certification. High-quality animal and resident appearance assets still require visual approval.
