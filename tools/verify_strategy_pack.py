"""Verify signed Android assets actually contain the online strategic app,
not the offline preview or obsolete walking scene. Do not extract config."""
import sys,zipfile,pathlib
with zipfile.ZipFile(sys.argv[1]) as z:
    entries=set(z.namelist())
    # Godot Android Gradle exports resources directly under assets/ on Android.
    def present(needle):return any(needle in n for n in entries)
    if not (present('strategy/live_village.tscn') or present('live_village.tscn-')):
        # Some templates use the single project data pack, check only its
        # directory-table strings, never print or inspect runtime credentials.
        candidates=[n for n in entries if n.startswith('assets/') and n.endswith('.pck')]
        if not candidates:raise RuntimeError('Strategic entry scene absent from Android package')
        pck=z.read(candidates[0])
        assert all(key in pck for key in (b'boot.tscn',b'boot.gd',b'castle_appearance.gd',b'live_village.tscn',b'reference_resident.glb',b'estate_horse.glb',b'estate_horse.gd',b'context_arc.gd',b'outdoor_royal_hud.gd',b'production_panel.gd',b'production_coordinator.gd',b'market_contract.gd',b'distant_plot_batches.gd',b'daily_life_contract.gd',b'daily_life_panel.gd','resident_request_contract.gd','resident_request_panel.gd',b'resident_request_contract.gd',b'resident_request_panel.gd',b'starter_pack_panel.gd',b'story_panel.gd',b'story_text.gd',b'hero_panel.gd',b'referencehome1.glb',b'reference_tree.glb',b'reference_tree_far.glb',b'reference_tree_overview.glb',b'referencecastlewalls.glb',b'referenceestatecourt.glb',b'referenceestatekeep1.glb',b'referenceestatekeep2.glb',b'referenceestatekeep5.glb',b'referenceprivatekeep1.glb',b'referenceprivatekeep2.glb',b'referenceprivatekeep5.glb',b'private_court.gd',b'fixed_castle.gd',b'wood-gold.svg',b'castle-icons.svg',b'icons/profile.png',b'icons/castle.png',b'icons/missions.png',b'referencepalace.glb',b'royal_water.gd',b'village_bird.gd',b'referenceterrain.glb',b'live_entry.gd',b'village_session.gd'))
        assert b'occupied_village_stress.gd' not in pck and b'market_live_smoke.gd' not in pck and b'daily_life_smoke.gd' not in pck and b'resident_request_smoke.gd' not in pck
        assert b'strategy_preview.gd' not in pck and b'art/character/historical_traveler.glb.import' not in pck
        assert b'private-valley.jpg' not in pck and b'workers.png' not in pck
        assert all(f'referencecastle{i}.glb'.encode() not in pck for i in range(1,6))
        assert all(f'reference{view}keep{i}.glb'.encode() not in pck for view in ('private','estate') for i in (3,4))
    else:
        for key in ('scenes/strategy/boot.tscn','scripts/strategy/boot.gd','castle_appearance.gd','lotv-auth-seal.png','reference_resident.glb','estate_horse.glb','estate_horse.gd','context_arc.gd','outdoor_royal_hud.gd','production_panel.gd','production_coordinator.gd','market_contract.gd','distant_plot_batches.gd','daily_life_contract.gd','daily_life_panel.gd','starter_pack_panel.gd','story_panel.gd','story_text.gd','hero_panel.gd','referencehome1.glb','referencecastlewalls.glb','referenceestatecourt.glb','referenceestatekeep1.glb','referenceestatekeep2.glb','referenceestatekeep5.glb','referenceprivatekeep1.glb','referenceprivatekeep2.glb','referenceprivatekeep5.glb','private_court.gd','fixed_castle.gd','wood-gold.svg','castle-icons.svg','icons/profile.png','icons/castle.png','icons/missions.png',
                    'reference_tree.glb','reference_tree_far.glb','reference_tree_overview.glb','referenceterrain.glb','referencepalace.glb','royal_water.gd','village_bird.gd',
                    'scripts/strategy/live_entry.gd','scripts/strategy/village.gd','village_session.gd','secure_session.gd'):
            # Godot compiles GDScript to .gdc in some exports; match stems.
            assert present(key) or present(key.removesuffix('.gd')),key
        assert not present('occupied_village_stress.gd') and not present('market_live_smoke.gd') and not present('daily_life_smoke.gd') and not present('resident_request_smoke.gd')
        assert not present('strategy_preview.gd')
        assert not present('historical_traveler.glb')
        assert not present('private-valley.jpg') and not present('workers.png')
        assert not any(present(f'referencecastle{i}.glb') for i in range(1,6))
        assert not any(present(f'reference{view}keep{i}.glb') for view in ('private','estate') for i in (3,4))
    print('PASS signed package contains live strategy entry and resident assets; no visual-review harness or old avatar asset.')
print(f'Package file bytes: {pathlib.Path(sys.argv[1]).stat().st_size:,}')

