"""电路工坊后端回归：只访问临时 SQLite，禁止网络及 HTTP 请求。"""
import copy
import json
import socket
import sys
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import circuit_engine as engine
import circuit_results
import circuit_service as service
import circuit_workshop as workshop
import database as db
import level_content as content
from chapters import BY_ID
from quest_model import blank_progress
from server import make_handler


class CircuitWorkshopTests(unittest.TestCase):
    def setUp(self):
        for method in ('connect', 'connect_ex', 'bind', 'sendto'):
            guard = patch.object(socket.socket, method,
                                 side_effect=AssertionError('本测试禁止网络操作'))
            guard.start()
            self.addCleanup(guard.stop)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'workshop-test.sqlite3'
        db.init(self.path)
        content.publish(self.path)
        self.uid = db.create_user(self.path, 'workshop_student', 'Password123', '工坊学生')['id']
        self.other = db.create_user(self.path, 'other_student', 'Password123', '另一学生')['id']
        self.specs = {s['id']: s for s in content.installed_specs()}
        self.ids = [level for _, _, _, levels in workshop.VOLUMES for level in levels]

    def fixture(self, name):
        return json.loads((ROOT / 'tests/circuit_fixtures' / (name + '.json')).read_text('utf-8'))

    def draft(self, level, graph=None, tasks=None):
        info = service.get_level(self.path, self.uid, level)['level']
        saved = db.list_progress(self.path, self.uid)
        state = copy.deepcopy(saved[0]['state']) if saved else {'schemaVersion': 2, 'circuitLevels': {}}
        if tasks is not None:
            state['tasks'] = tasks
        state.setdefault('circuitLevels', {})[level] = {
            'levelVersion': info['levelVersion'],
            'graph': graph if graph is not None else info['initialGraph'],
            'simulationState': {},
        }
        with closing(db.connect(self.path)) as con:
            content.validate_circuit_save(con, self.uid, 'ch1', state)
        result, _ = db.save_progress(self.path, self.uid, 'ch1', 'workshop_draft', state,
                                     saved[0]['revision'] if saved else 0)
        self.assertIsNotNone(result)
        return state

    def seed_score(self, level, *, uid=None, completed=True, official=True, details=None,
                   score_uid=None):
        uid = self.uid if uid is None else uid
        with closing(db.connect(self.path)) as con:
            attempt = 'history-' + str(con.execute('SELECT COUNT(*) FROM attempts').fetchone()[0])
            con.execute('INSERT INTO attempts VALUES(?,?,?,?)', (attempt, uid, 'ch1', db.now_iso()))
            score = con.execute('INSERT INTO scores(user_id,chapter_id,score,completed,details_json,attempt_id,submitted_at) '
                                'VALUES(?,?,?,?,?,?,?)',
                                (uid if score_uid is None else score_uid, 'ch1', 100, int(completed),
                                 json.dumps(details or {}), attempt, db.now_iso())).lastrowid
            if official:
                con.execute('INSERT INTO circuit_level_attempts(attempt_id,user_id,level_id,level_version,score_id) '
                            'VALUES(?,?,?,?,?)', (attempt, uid, level, 1, score))
            con.commit()

    def seed_previous(self, level):
        for previous in self.ids[:self.ids.index(level)]:
            self.seed_score(previous)

    def entries(self):
        return [level for v in service.get_workshop(self.path, self.uid)['volumes'] for level in v['levels']]

    def assert_denied(self, level, version=1, code='LEVEL_NOT_READY'):
        with self.assertRaises(engine.CircuitError) as caught:
            service.start_attempt(self.path, self.uid, level, version)
        self.assertEqual(caught.exception.code, code)

    def dispatch(self, *, user=None, headers=None):
        handler = make_handler(self.path).__new__(make_handler(self.path))
        handler.path = '/api/circuit/workshop'
        handler.headers = headers or {}
        handler.reply_json = Mock()
        if user is not None:
            handler.current_user = Mock(return_value=user)
        handler.dispatch('GET')
        return handler.reply_json.call_args.args

    def test_catalog_covers_23_specs_once_and_respects_package_dependencies(self):
        response = service.get_workshop(self.path, self.uid)
        self.assertEqual((len(response['volumes']), response['totalCount'], response['completedCount']), (5, 23, 0))
        self.assertEqual(len(set(self.ids)), 23)
        self.assertEqual(set(self.ids), set(self.specs))
        self.assertEqual(response['nextLevelId'], 'ch1_cmos_not')
        entries = self.entries()
        self.assertEqual([e['id'] for e in entries if e['unlocked']], ['ch1_cmos_not'])
        previous_symbols = set()
        for entry in entries:
            spec = self.specs[entry['id']]
            self.assertTrue(set(spec['allowedPackages']) <= previous_symbols)
            previous_symbols.add(spec['award']['symbol'])
            self.assertEqual(entry['title'], spec['title'])
            self.assertEqual(entry['chapterId'], spec['chapterId'])
            self.assertEqual(entry['description'], spec.get('description', ''))
        serialized = json.dumps(response)
        self.assertNotIn('hiddenVectors', serialized)
        self.assertNotIn('sequentialScripts', serialized)

    def test_catalog_is_read_only_and_creates_no_progress_enrollment_or_timer(self):
        with closing(db.connect(self.path)) as con:
            before = con.total_changes
            workshop.catalog(con, self.uid)
            self.assertEqual(con.total_changes, before)
            for table in ('progress', 'scores', 'attempts', 'circuit_enrollments'):
                self.assertEqual(con.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0], 0)
            self.assertIsNone(con.execute("SELECT name FROM sqlite_master WHERE name='circuit_level_run_timers'").fetchone())

    def test_route_dispatch_permissions_and_contract_without_http(self):
        status, payload = self.dispatch(user={'id': self.uid, 'role': 'student', 'needsPasswordSetup': False})
        self.assertEqual(status, 200)
        self.assertEqual(payload, service.get_workshop(self.path, self.uid))
        for role in ('teacher', 'admin'):
            status, payload = self.dispatch(user={'id': self.uid, 'role': role, 'needsPasswordSetup': False})
            self.assertEqual((status, payload['code']), (403, 'FORBIDDEN'))
        status, payload = self.dispatch()
        self.assertEqual((status, payload['code']), (401, 'UNAUTHORIZED'))
        status, payload = self.dispatch(user={'id': self.uid, 'role': 'student', 'needsPasswordSetup': True})
        self.assertEqual((status, payload['code']), (403, 'PASSWORD_SETUP_REQUIRED'))

    def test_later_pass_allows_replay_but_cannot_unlock_across_missing_previous(self):
        later = 'ch1_binary_decoder'
        self.seed_score(later)
        entries = {e['id']: e for e in self.entries()}
        self.assertTrue(entries[later]['completed'])
        self.assertTrue(entries[later]['unlocked'])
        self.assertFalse(entries['ch1_half_adder']['unlocked'])
        self.draft(later, self.fixture('binary_decoder'))
        self.assertIn('attemptId', service.start_attempt(self.path, self.uid, later, 1))
        self.draft('ch1_half_adder')
        self.assert_denied('ch1_half_adder')
        for previous in self.ids[:self.ids.index('ch1_half_adder')]:
            if previous != later:
                self.seed_score(previous)
        self.assertIn('attemptId', service.start_attempt(self.path, self.uid, 'ch1_half_adder', 1))

    def test_demo_forged_metadata_failed_scores_and_other_users_do_not_unlock(self):
        first, second = self.ids[:2]
        self.seed_score(first, uid=self.other)
        self.seed_score(first, official=False, details={
            'assessmentType': 'circuit_server', 'levelId': first, 'completed': True})
        self.seed_score(first, completed=False, details={'passedCount': 2, 'totalCount': 2})
        self.seed_score(first, score_uid=self.other)
        self.assertEqual(service.get_workshop(self.path, self.uid)['completedCount'], 0)
        self.draft(second)
        self.assert_denied(second)

    def test_historical_formal_pass_needs_no_new_metadata_or_duration(self):
        self.seed_score(self.ids[0], details={'score': 100, 'passedCount': 2, 'totalCount': 2})
        self.seed_score(self.ids[0], completed=False)
        response = service.get_workshop(self.path, self.uid)
        self.assertEqual((response['completedCount'], response['nextLevelId']), (1, self.ids[1]))
        self.draft(self.ids[1])
        self.assertIn('attemptId', service.start_attempt(self.path, self.uid, self.ids[1], 1))

    def test_every_workshop_level_can_start_in_teaching_order_without_story_tasks(self):
        for level in self.ids:
            with self.subTest(level=level):
                self.draft(level)
                attempt = service.start_attempt(self.path, self.uid, level, 1)
                self.assertEqual(attempt['levelId'], level)
                self.seed_score(level)
        self.assertNotIn('tasks', db.list_progress(self.path, self.uid)[0]['state'])

    def test_all_completed_count_and_no_next_level(self):
        for level in self.ids:
            self.seed_score(level)
        response = service.get_workshop(self.path, self.uid)
        self.assertEqual((response['completedCount'], response['totalCount'], response['nextLevelId']), (23, 23, None))
        self.assertTrue(all(e['completed'] and e['unlocked'] for e in self.entries()))

    def test_workshop_still_requires_saved_draft_version_and_entry_timer(self):
        level = self.ids[0]
        service.get_level(self.path, self.uid, level)
        self.assert_denied(level)
        db.save_progress(self.path, self.uid, 'ch1', 'empty', {'schemaVersion': 2}, 0)
        self.assert_denied(level)
        self.draft(level)
        self.assert_denied(level, 2, 'LEVEL_VERSION_MISMATCH')
        with closing(db.connect(self.path)) as con:
            con.execute('DELETE FROM circuit_level_run_timers WHERE user_id=?', (self.uid,))
            con.commit()
        self.assert_denied(level, code='LEVEL_TIMER_NOT_STARTED')
        with closing(db.connect(self.path)) as con:
            self.assertEqual(con.execute('SELECT COUNT(*) FROM attempts').fetchone()[0], 0)

    def test_get_and_saved_draft_cannot_bypass_locked_attempt(self):
        self.draft('ch1_binary_decoder')
        self.assert_denied('ch1_binary_decoder')
        self.assertEqual(service.get_workshop(self.path, self.uid)['completedCount'], 0)

    def test_workshop_grade_uses_shared_results_timer_and_idempotent_submission(self):
        level = self.ids[0]
        graph = self.fixture('cmos_not')
        started = (datetime.now(timezone.utc) - timedelta(seconds=60)).isoformat()
        with patch.object(service, '_utc_now', return_value=started):
            state = self.draft(level, graph)
        progress = db.list_progress(self.path, self.uid)
        attempt = service.start_attempt(self.path, self.uid, level, 1)['attemptId']
        body = {'attemptId': attempt, 'levelVersion': 1, 'graph': graph}
        result = service.submit(self.path, self.uid, level, body)
        self.assertTrue(result['completed'])
        self.assertGreaterEqual(result['submission']['durationSeconds'], 60)
        self.assertTrue(any(package['symbol'] == 'cmos_not'
                            for package in service.get_registry(self.path, self.uid)['packages']))
        duplicate = service.submit(self.path, self.uid, level, body)
        self.assertFalse(duplicate['created'])
        self.assertEqual(duplicate['record']['submissionCount'], 1)
        self.assertEqual(db.list_progress(self.path, self.uid), progress)
        self.assertNotIn('tasks', state)
        mine = circuit_results.mine(self.path, self.uid)['results']
        self.assertEqual(len(mine), 1)
        self.assertEqual((mine[0]['levelId'], mine[0]['assessmentType'], mine[0]['completed']),
                         (level, 'circuit_server', True))
        self.assertEqual(circuit_results.mine(self.path, self.other)['results'], [])
        self.assertEqual(service.get_workshop(self.path, self.uid)['nextLevelId'], self.ids[1])
        self.draft(self.ids[1], self.fixture('cmos_nand'))
        self.assertIn('attemptId', service.start_attempt(self.path, self.uid, self.ids[1], 1))
        with self.assertRaises(engine.CircuitError) as caught:
            service.submit(self.path, self.other, level, body)
        self.assertEqual(caught.exception.code, 'INVALID_ATTEMPT')

    def test_partial_workshop_submission_keeps_next_locked(self):
        level = self.ids[0]
        state = self.draft(level)
        attempt = service.start_attempt(self.path, self.uid, level, 1)['attemptId']
        result = service.submit(self.path, self.uid, level, {
            'attemptId': attempt, 'levelVersion': 1, 'graph': state['circuitLevels'][level]['graph']})
        self.assertFalse(result['completed'])
        self.assertIsNone(result['package'])
        self.assertFalse(self.entries()[1]['unlocked'])

    def test_story_eligibility_remains_available_without_workshop_previous_passes(self):
        level = 'ch1_binary_decoder'
        quest = next(q for q in BY_ID['ch1']['quests']['side'] if q['id'] == 'binary-decoder')
        progress = blank_progress(quest)
        progress['status'] = 'accepted'
        state = self.draft(level, self.fixture('binary_decoder'), tasks={'side': {'binary-decoder': progress}})
        self.assert_denied(level)
        progress['steps']['listen-workshop'] = {'status': 'done', 'evidence': {
            'type': 'dialogue-finished', 'dialogueId': 'mengjin-workshop-closing'}}
        state['tasks']['side']['binary-decoder'] = progress
        db.save_progress(self.path, self.uid, 'ch1', 'story_intro', state, 1)
        self.assertIn('attemptId', service.start_attempt(self.path, self.uid, level, 1))
        self.assertFalse(next(e for e in self.entries() if e['id'] == level)['unlocked'])

    def test_workshop_pass_does_not_skip_story_dialogues_and_can_be_reused_later(self):
        level = 'ch1_binary_decoder'
        self.seed_previous(level)
        state = self.draft(level, self.fixture('binary_decoder'))
        attempt = service.start_attempt(self.path, self.uid, level, 1)['attemptId']
        service.submit(self.path, self.uid, level, {
            'attemptId': attempt, 'levelVersion': 1, 'graph': self.fixture('binary_decoder')})
        self.assertEqual(db.list_progress(self.path, self.uid)[0]['state'], state)
        quest = next(q for q in BY_ID['ch1']['quests']['side'] if q['id'] == 'binary-decoder')
        progress = blank_progress(quest)
        progress['status'] = 'accepted'
        state['tasks'] = {'side': {'binary-decoder': progress}}
        db.save_progress(self.path, self.uid, 'ch1', 'accept_story', state, 1)
        skipped = copy.deepcopy(state)
        skipped['tasks']['side']['binary-decoder']['steps']['decode-four-combinations'] = {
            'status': 'done', 'evidence': {'levelId': level, 'assessmentType': 'circuit_server'}}
        with self.assertRaisesRegex(ValueError, '前面'):
            db.save_progress(self.path, self.uid, 'ch1', 'skip_intro', skipped, 2)
        progress['steps']['listen-workshop'] = {'status': 'done', 'evidence': {
            'type': 'dialogue-finished', 'dialogueId': 'mengjin-workshop-closing'}}
        db.save_progress(self.path, self.uid, 'ch1', 'intro', state, 2)
        progress['steps']['decode-four-combinations'] = {
            'status': 'done', 'evidence': {'levelId': level, 'assessmentType': 'circuit_server'}}
        db.save_progress(self.path, self.uid, 'ch1', 'reuse_grade', state, 3)
        progress['status'] = 'completed'
        with self.assertRaisesRegex(ValueError, '先完成'):
            db.save_progress(self.path, self.uid, 'ch1', 'skip_report', state, 4)
        self.assertEqual(db.list_progress(self.path, self.uid)[0]['revision'], 4)

    def test_catalog_keeps_user_enrolled_version(self):
        level = self.ids[0]
        service.get_level(self.path, self.uid, level)
        newer = copy.deepcopy(self.specs[level])
        newer.update(version=2, title='新版非门')
        with closing(db.connect(self.path)) as con:
            con.execute('INSERT INTO circuit_level_snapshots VALUES(?,?,?,?,?)',
                        (level, 2, content.digest(newer), content.canonical(newer), db.now_iso()))
            con.commit()
        self.assertEqual(self.entries()[0]['levelVersion'], 1)
        other = service.get_workshop(self.path, self.other)['volumes'][0]['levels'][0]
        self.assertEqual((other['levelVersion'], other['title']), (2, '新版非门'))


if __name__ == '__main__':
    unittest.main()
