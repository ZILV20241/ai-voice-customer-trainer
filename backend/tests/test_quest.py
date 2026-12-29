import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

sandbox = tempfile.TemporaryDirectory()
os.environ.update(TRAINER_DATA_DIR=sandbox.name, PUBLIC_URL="http://local.test")
from app import main
from app.database import Database
from app.evaluator import normalize_report, DIMENSION_LIMITS, ReportEvaluator
from app.field_cases import requests_media, valid_url
from app.scenarios import SCENARIOS, role_scenario, list_public_scenarios

URL = 'https://www.xiaohongshu.com/explore/' + 'e'*24
FULL = normalize_report({"dimensions":{k:{"score":m} for k,m in DIMENSION_LIMITS.items()}})


class Quest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.db = Database(Path(self.dir.name)/'temp.db')
        self.enterContext(patch.object(main, 'db', self.db))
        self.enterContext(patch.dict(main.SOURCES, {"field-noise": URL}))
        self.student = self.user('one')
        self.admin = self.user('boss', 'admin')

    def user(self, name, role='employee'):
        self.db.create_employee(name,name,name,"test-only",role,False)
        self.db.create_auth_session(main.token_digest(name), name, '2099-01-01T00:00:00+00:00')
        client = TestClient(main.app)
        client.cookies.set(main.AUTH_COOKIE,name)
        return client

    def call(self,mode='practice'):
        res = self.student.post('/api/sessions',json={"scenario_id":"field-noise","mode":mode})
        self.assertEqual(res.status_code,200,res.text)
        sid = res.json()["id"]
        self.db.mark_connected(sid)
        self.db.add_turn(sid,"customer","有问题想请教。")
        return res.json()

    def finish(self, report=FULL, mode='practice', spoken=True):
        sid=self.call(mode)["id"]
        if spoken:
            self.db.add_turn(sid,'employee','什么时候有声音呢？')
        self.db.begin_analysis(sid,15)
        self.db.complete_report(sid, report)
        return sid

    def test_modes_profiles(self):
        cases=[self.call()['scenario'] for _ in range(6)]
        self.assertEqual(len(set(c['style'] for c in cases)),6)
        self.assertEqual(len(set(role_scenario('field-noise',i,'female-natural')['customer_opening'] for i in range(6))),6)
        self.assertEqual(self.call('exam')['scenario']['tags'],[])
        self.assertFalse(any("hidden_facts" in sc or "evaluation_brief" in sc for sc in list_public_scenarios()))
        self.assertEqual(self.student.post('/api/sessions',json={'mode':'other'}).status_code,422)

    def test_media(self):
        sid=self.call()["id"]
        path='/api/sessions/'+sid
        def count():
            return sum('post' in t for t in self.student.get(path).json()['turns'])
        self.assertEqual(count(),0)
        self.db.add_turn(sid,"employee","您不用发视频，我可以帮您转视频客服。")
        self.assertEqual(count(),0)
        self.db.add_turn(sid,"employee","您好。麻烦发一段已有的视频可以吗？")
        self.assertEqual(count(),1)
        self.db.add_turn(sid,"employee","发一下照片。")
        self.assertEqual(count(),1)
        stranger=self.user('two')
        self.assertEqual(stranger.get(path).status_code,404)
        self.assertEqual(stranger.post(path+'/request-post').status_code,404)
        self.assertNotIn(URL,self.student.get('/api/overview').text)

    def test_button(self):
        path='/api/sessions/'+self.call()['id']
        for _ in range(2):
            self.assertEqual(self.student.post(path+'/request-post').status_code,200)
        self.assertEqual(self.student.get(path).json()['turns'][0]['post']['url'],URL)
        for bad in ['https://other.example/','javascript:alert(1)', URL+'junk']:
            self.assertFalse(valid_url(bad))
        for ask in ['可以看下截图吗？','发个照片吧','您有现场录像吗？','给我看看小红书链接']:
            self.assertTrue(requests_media(ask))
        for other in ['可以打开地图吗','请勿拍视频','我给您发链接','方便转视频客服吗']:
            self.assertFalse(requests_media(other))

    def test_scores(self):
        self.assertEqual(FULL["call_quality_score"],100)
        self.finish(ReportEvaluator._error_report('error'))
        self.finish(ReportEvaluator._empty_call_report(),spoken=False)
        self.finish({**FULL,"unscored":True},mode="focus")
        self.finish(mode='guide')
        self.finish(mode='exam')
        result=self.student.get('/api/overview').json()
        self.assertEqual(result["stats"],{"total":1,"average":100,"best":100})
        self.assertEqual(result["daily"],3)
        self.assertEqual(self.admin.get('/api/admin/overview').json()['team']['total_sessions'],1)

    def test_60(self):
        for j in range(60):
            sid=self.finish()
        self.db.complete_report(sid,FULL)
        self.assertEqual(self.db.daily_counts()['one'],60)
        self.assertEqual(len(self.student.get('/api/overview').json()['cleared']),1)

    def test_public_sources(self):
        import json
        sources=json.loads((Path(__file__).parents[1]/'app/public_posts.json').read_text())
        self.assertEqual(set(sources), {key for key in SCENARIOS if key.startswith('field-')})
        self.assertEqual(len(set(sources.values())),60)
        self.assertTrue(all(
            valid_url(link)
            and (
                link.startswith('https://www.xiaohongshu.com/search_result?keyword=')
                or (
                    link.startswith('https://www.xiaohongshu.com/discovery/item/')
                    and 'xsec_token=' in link
                )
            )
            for link in sources.values()
        ))

    def test_case_bank(self):
        cases = [s for k,s in SCENARIOS.items() if k.startswith("field-")]
        self.assertEqual(len(cases),60)
        self.assertEqual(len({s["title"] for s in cases}),60)
        self.assertEqual(sum(s["media_type"]=="视频" for s in cases),19)
        self.assertTrue(all(s["hidden_facts"] and s["evaluation_brief"] for s in cases))

    def test_legacy_and_real_zero(self):
        import copy
        old = copy.deepcopy(FULL)
        old["dimensions"]["closure"] = dict(max=5,score=5)
        old.update(call_quality_score=95)
        self.finish(old)
        self.finish(normalize_report({"dimensions":{}}))
        result=self.student.get("/api/overview").json()
        self.assertEqual(result["stats"]["average"],0)
        self.assertEqual(result["stats"]["total"],1)
        self.assertEqual(result["cleared"],[])

    def test_evaluator(self):
        import asyncio, json
        from types import SimpleNamespace
        from unittest.mock import AsyncMock
        sid=self.call()["id"]
        self.db.add_turn(sid, "employee", "请您先停止使用，确认后再联系。")
        config=SimpleNamespace(deepseek_api_key="test",deepseek_base_url="https://example.invalid",deepseek_model="test")
        evaluator=ReportEvaluator(self.db,config)
        response={**FULL,"rewrite":"先了解发生时机。","evidence":[{"quote":"有问题想请教。"},{"quote":"请您先停止使用"}]}
        with patch.object(evaluator._client.chat.completions,"create",new=AsyncMock(return_value=SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(response)))]))):
            asyncio.run(evaluator.evaluate(sid))
        report=self.db.get_session(sid)["report"]
        self.assertEqual(len(report["evidence"]),1)
        self.assertEqual(report["rewrite"],response["rewrite"])

    def test_tasks(self):
        payload=dict(employee_id="one",scenario_id="field-noise",target=2,due="2099-12-01")
        for client,status in [(self.student,403),(self.admin,200)]:
            self.assertEqual(client.post('/api/admin/tasks',json=payload).status_code,status)
        sid=self.finish()
        self.assertEqual(self.student.get('/api/overview').json()['tasks'][0]['done'],1)
        for client,status in [(self.student,403),(self.admin,200)]:
            self.assertEqual(client.post('/api/admin/review/'+sid,json={"note":"已复核"}).status_code,status)
        self.assertEqual(len(self.student.get('/api/sessions/'+sid).json()['reviews']),1)


if __name__ == '__main__':
    unittest.main()
