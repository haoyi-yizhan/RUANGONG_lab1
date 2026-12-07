"""Create auditable TP/FP records from observed reports; never fabricate raw diagnostics."""
import json
from pathlib import Path
root = Path(__file__).resolve().parents[1]
def save(tool, name, records):
    (root / 'analyze' / tool / name).write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
def record(identifier, cwe, name, file, line, at, evidence, explanation, scope='baseline'):
    return dict(id=identifier, CWE=cwe, name=name, File=file, Line=line, At=at,
                evidence=evidence, adjudication=explanation, scope=scope)
es = json.loads((root/'analyze/ESLint/recommended-first-scan.json').read_text(encoding='utf-8'))
app = next(row for row in es if row['file']=='public/app.js')
count = next(row for row in es if row['file']=='scripts/count-lines.mjs')
inj = json.loads((root/'analyze/ESLint/injected-final.json').read_text(encoding='utf-8'))
undef = next(m for r in inj if r['mutation']=='undefined-name' for p in r['reports'] for m in p['messages'] if m['ruleId']=='no-undef')
save('ESLint', 'true_positive.json', [
    record('ES-TP1','CWE-457','no-undef','lab3/src/queries.mjs',undef['line'],undef['message'],
        'analyze/ESLint/injected-final.json; analyze/mutation-results.json',
        '植入occupiedSeats未定义；实际执行抛ReferenceError。', 'isolated injection'),
    record('ES-TP2','CWE-563','no-useless-assignment','lab3/scripts/count-lines.mjs',count['messages'][0]['line'],count['messages'][0]['message'],
        'analyze/ESLint/recommended-first-scan.json',
        '赋值后立即break，该局部值未再使用；属于真实死赋值/维护问题，不是业务失败。'),
])
save('ESLint', 'false_positive.json', [
    record(f'ES-FP{i+1}','N/A','no-irregular-whitespace', 'lab3/public/app.js',m['line'],m['message'],
        'analyze/ESLint/recommended-first-scan.json',
        '中文界面模板字符串中的排版空白，不影响执行；这是相对于“运行缺陷”的误报，按原规则语法定义告警本身正确。通过skipTemplates配置表达项目口径。')
    for i,m in enumerate(app['messages']) if m['ruleId']=='no-irregular-whitespace'
])
save('ChatGPT','true_positive.json',[
    record('LLM-TP1','CWE-476','Nested null input','lab3/src/events.mjs',22,'text(tier.name, ...)',
        'evidence/baseline/regression.stdout.txt; evidence/baseline/fuzz.json',
        'null票档使DomainError约定被TypeError打断；HTTP为500而应为400。'),
    record('LLM-TP2','CWE-778','Missing denial audit','lab3/src/queries.mjs',174,'ensure(!filters.userId || filters.userId === actor.id, ...)',
        'evidence/baseline/regression.stdout.txt; evidence/final/regression.stdout.txt',
        '拒绝正确但漏日志，违反REQ-024；未发现订单泄露。'),
    record('LLM-TP3','CWE-840','Cross-session conjunction','lab3/src/queries.mjs',103,'independent EXISTS for available tiers',
        'evidence/baseline/regression.stdout.txt; evidence/final/regression.stdout.txt',
        'A厅满B厅有票仍命中A厅+有票，修复后所有条件关联同一session。'),
])
save('ChatGPT','false_positive.json',[
    record('LLM-FP1','CWE-841','Duplicate debit hypothesis','lab3/src/trading.mjs',143,'two consecutive recordPayment calls',
        'analyze/mutation-results.json',
        '仅作为候选命题检验；UNIQUE(order_id)及事务回滚使实际扣款0次，不能称为重复扣款。实际可用性错误不被否认。','isolated injection'),
    record('LLM-FP2','CWE-840','Oversell hypothesis','lab3/src/trading.mjs',51,'available >= 0 || waitlist',
        'analyze/mutation-results.json',
        '仅放宽入口不导致超售，后续available>0决定pending/waiting；实际是未经选择候补预付。','isolated injection'),
])
formal = json.loads((root/'analyze/Z3/result.json').read_text(encoding='utf-8'))
save('Z3','true_positive.json',[
    record(f'Z3-TP{i+1}',cwe,name,'lab4/scripts/formal.py',None,model,
        'analyze/Z3/result.json', explanation,'mathematical model injection')
    for i,(cwe,name,model,explanation) in enumerate([
        ('CWE-840','Oversell in reduced reservation model','occupied=capacity=1; guard remaining>=0',
         '模型允许occupied+1超过capacity；只证明简化模型错误，实际JS另有状态保护，不能外推实际超售。'),
        ('CWE-682','Wrong refund sign','paid=2, fee=1, refund=paid+fee',
         '加号使金额守恒失败；实际JS植入副本也得到错误报价。'),
        ('CWE-841','Reversed queue','first=1, second=2, selected=2',
         '两人队列模型的倒序违背FIFO，实际植入副本亦复现。'),
    ])
])
save('Z3','false_positive.json',[])
program = json.loads((root/'analyze/esverify/result.json').read_text(encoding='utf-8'))
selected = []
for row in program['results']:
    if row['name'] == '08-refund-core-correct':
        continue
    assert row['runtimeReplay']['actualMismatch']
    message = next(m for m in row['messages'] if m.get('type') == 'incorrect')
    selected.append(record('ESVERIFY-TP'+str(len(selected)+1),
        'CWE-682' if 'sign' in row['name'] else 'CWE-193',
        'Wrong refund sign' if 'sign' in row['name'] else 'Three-day boundary',
        'lab4/analyze/esverify/cases/'+row['name']+'.js',
        message['loc']['start']['line'], message['description'],
        'analyze/esverify/result.json; analyze/esverify/smt/',
        'esverify生成反例，真实JS重放与原函数结果不同；具体输入和前后结果见runtimeReplay。',
        'isolated mutation of extracted refund core'))
save('esverify','true_positive.json',selected)
save('esverify','false_positive.json',[])
biome = json.loads((root/'analyze/Biome/summary.json').read_text(encoding='utf-8'))
metrics = {'definition':'Selected report false discovery proportion FP/(TP+FP), not classical FPR=FP/(FP+TN). TN not measured.',
    'ESLint':{'TP':2,'FP':3,'selected':5,'FP_share':0.6},
    'ChatGPT':{'confirmedFindings':3,'rejectedHypotheses':2,'FP_share':None,
        'reason':'No independently preserved original model output for the rejected hypotheses; do not estimate a model false-report rate.'},
    'esverify':{'TP':2,'FP':0,'selected':2,'FP_share':0.0},
    'Biome':{'TP':biome['selectedReports']['truePositive'],
        'FP':biome['selectedReports']['falsePositive'],
        'selected':4,'FP_share':biome['selectedReports']['falseDiscoveryShare'],
        'scope':'isolated fixtures; eval diagnostic is a correct policy match, not proof of code injection'},
    'Z3_supplement':{'TP':3,'FP':0,'selected':3,'FP_share':0.0,'scope':'manual models only; not a separate primary tool'},
    'limits':'Small intentionally selected samples and different scopes, not a general ranking or detection probability.'}
(root/'analyze/metrics.json').write_text(json.dumps(metrics,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(metrics,ensure_ascii=False,indent=2))
