from story_contract_helper import assert_story_contract, assert_quiz_contract, assert_scene_art
"""Mengjin official school: chapter routes, NPC placements, four board rules,
trusted submitted evidence and preservation of both original map coordinates."""
import ast
import copy
import hashlib
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.story_board_rules import valid_board_answers, RULES
from backend.story_step_evidence import validate_ordered_evidence


def school_quests():
    tree=ast.parse((ROOT/'backend/chapters.py').read_text(encoding='utf-8'))
    names={'mengjin_school_upper_quest','mengjin_school_lower_quest'}
    selected=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name in names]
    env={}
    exec(compile(ast.Module(body=selected,type_ignores=[]),str(ROOT/'backend/chapters.py'),'exec'),env)
    return [env['mengjin_school_upper_quest'](),env['mengjin_school_lower_quest']()]


class TestSchoolMainline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.upper, cls.lower=school_quests()
        cls.story=json.loads((ROOT/'public/story/ch1.json').read_text(encoding='utf-8'))
        cls.dialogues={d['id']:d for d in cls.story['dialogues']}

    def test_story_targets_and_dialogues(self):
        for quest in (self.upper,self.lower):
            target=self.story['questTargets'][quest['id']]
            self.assertEqual(target['scene']['autoAccept'],True)
            self.assertEqual(target['scene']['autoSubmit'],True)
            self.assertEqual(set(target['steps']),{s['id'] for s in quest['steps']})
            self.assertEqual(set(target['scene']['actions']),{s['id'] for s in quest['steps']}|{'done','review'})
            self.assertEqual(quest['completion']['mode'],'test-only')
            self.assertEqual(quest['completion']['levelIds'],[])
            self.assertTrue(quest['completion']['requireAllSteps'])
            for step in quest['steps']:
                did=step['condition']['dialogueId']
                self.assertEqual(target['steps'][step['id']]['id'],did)
                self.assertIn(did,self.dialogues)
                self.assertNotIn('options',self.dialogues[did])
            self.assertEqual(target['scene']['actions'][quest['steps'][-1]['id']][0]['action'],'complete-and-submit')
        self.assertEqual(self.upper['prerequisites'],['mengjin-diviner-mainline'])
        self.assertEqual(self.lower['prerequisites'],[self.upper['id']])

    def test_school_has_separate_actors_and_the_right_npc_binds_to_each_quest(self):
        overlays={d['id']:d for d in self.story['locations']}
        slots=overlays['mengjin-school-courtyard']['characterPlacements']
        self.assertEqual([(s['characterId'],s['x'],s['questId']) for s in slots],
                         [('zi',450,self.upper['id']),('chou',658,self.lower['id'])])
        self.assertIn('hai',{c['id'] for c in self.story['characters']})
        self.assertEqual({c['id'] for c in self.story['characters']} & {'zi','chou'}, {'zi','chou'})
        # Confirm school board lesson is never accidentally bound to the old decoder.
        self.assertFalse(any('ch1_binary_decoder' in str(t) for t in
                             [self.story['questTargets'][self.upper['id']],self.story['questTargets'][self.lower['id']]]))

    def test_truth_table_correctness_and_strict_server_evidence(self):
        assert_quiz_contract(self, ['mengjin-school-truth-table'])

    def test_remaining_tasks_have_server_verified_answers(self):
        assert_quiz_contract(self, ['mengjin-school-fault-check', 'mengjin-school-delay-path', 'mengjin-school-signal-regen'])

    def test_board_specifications_are_explicit_and_image_is_user_upload(self):
        assert_scene_art(self, ['mengjin-school-day'])
        assert_story_contract(self, 'mengjin-school-lower', ['school-lower-intro', 'school-lower-report', 'school-mengjin-summary'])

    def test_map_has_only_two_original_spots_in_original_positions(self):
        js=(ROOT/'public/chapter-one-region-maps.js').read_text(encoding='utf-8')
        self.assertIn("id:'mengjin-inner-court', x:0.3340, y:0.4030",js)
        self.assertIn("id:'mengjin-river-gate', x:0.5930, y:0.5660",js)
        self.assertIn("locationId:'mengjin-school-courtyard'",js)
        self.assertNotIn('mengjin-third-dot',js)

if __name__=='__main__':unittest.main()
