from story_contract_helper import assert_story_contract, assert_quiz_contract, assert_scene_art
"""嫣沩日夜正式主线：服务端证据、场景绑定、全部三页算稿。"""
import ast
import copy
import hashlib
import json
from pathlib import Path
import sys
from backend.chapters import BY_ID
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.story_board_rules import valid_board_answers
from backend.story_step_evidence import validate_ordered_evidence


def quest(start):
    tree=ast.parse((ROOT/'backend/chapters.py').read_text('utf-8'))
    definitions=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=='yanwei_quest']
    assert len(definitions)==1
    scope={}
    exec(compile(ast.Module(body=definitions,type_ignores=[]),'chapters.py','exec'),scope)
    return scope['yanwei_quest'](start)

class TestYanweiMainline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.story=json.loads((ROOT/'public/story/ch1.json').read_text('utf-8'))
        cls.dialogues={d['id']:d for d in cls.story['dialogues']}
        cls.rules=json.loads((ROOT/'public/scene-activities/mengjin-teaching-boards.json').read_text('utf-8'))['yanwei']

    def test_two_lights_two_quests_three_lessons_nine_steps(self):
        assert_story_contract(self, 'yanwei-day-four', ['yanwei-four-intro', 'yanwei-four-note'])
        assert_story_contract(self, 'yanwei-night-five-six', ['yanwei-five-intro', 'yanwei-five-note', 'yanwei-six-intro', 'yanwei-six-note'])

    def test_server_board_validation_and_tamper(self):
        answers={
            'yanwei-backflow-board':{'blocked':['C>B','D>A'],'diagnosis':'reverse-backflow','perturbationPassed':True},
            'yanwei-cascade-board':{'start':'A=1','stableTicks':[1,2,3],'fanoutLoads':2,'fanoutConclusion':'within-limit'},
            'yanwei-merge-board':{'tried':['pass-a','pass-b','const-0','const-1'],
                                  'targetOutputs':[0,0,0,1],'missingStructure':'merge-two'},
        }
        for q in [quest(4),quest(5)]:
            for step in q['steps']:
                board=step['condition'].get('boardId')
                if board is None:continue
                answer=answers[board]
                self.assertTrue(valid_board_answers(board,answer))
                progress={'steps':{step['id']:{'status':'done','evidence':{
                    'type':'dialogue-finished','dialogueId':step['condition']['dialogueId'],
                    'boardId':board,'boardAnswers':answer,
                }}}}
                validate_ordered_evidence(q,progress)
                bad=copy.deepcopy(answer);bad['extra']=True
                self.assertFalse(valid_board_answers(board,bad))
                progress['steps'][step['id']]['evidence']['boardAnswers']=bad
                with self.assertRaises(ValueError):validate_ordered_evidence(q,progress)
        self.assertFalse(valid_board_answers('yanwei-backflow-board',
            {**answers['yanwei-backflow-board'],'blocked':['C>B']}))
        self.assertFalse(valid_board_answers('yanwei-backflow-board',
            {**answers['yanwei-backflow-board'],'blocked':[{'bad':'edge'},'D>A']}))
        self.assertFalse(valid_board_answers('yanwei-cascade-board',
            {**answers['yanwei-cascade-board'],'stableTicks':[3,2,1]}))
        self.assertFalse(valid_board_answers('yanwei-merge-board',
            {**answers['yanwei-merge-board'],'tried':[{},'pass-a','pass-b','const-0']}))
        self.assertFalse(valid_board_answers('yanwei-merge-board',
            {**answers['yanwei-merge-board'],'targetOutputs':[0,0,1,1]}))

    def test_no_new_circuit_grades_and_expected_art(self):
        assert_scene_art(self, ['yanwei-riverside-day', 'yanwei-riverside-night'])
        for qid in ('yanwei-day-four', 'yanwei-night-five-six'):
            self.assertEqual(next(q for q in BY_ID['ch1']['quests']['side'] if q['id'] == qid)['completion']['levelIds'], [])

if __name__=='__main__':unittest.main()
