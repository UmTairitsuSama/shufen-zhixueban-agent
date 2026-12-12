"""python scripts/sync_exercises.py <已保存的中文学案 HTML>。仅在一致性检查通过后写回。"""
from pathlib import Path
import html
import json
import re
import sys

root = Path(__file__).resolve().parents[1] / 'js'
s = Path(sys.argv[1]).read_text(encoding='utf-8')
index = json.loads((root / 'study_guide_index.json').read_text(encoding='utf-8'))

def clean(t):
    return html.unescape(re.sub('<[^>]+>', '', t)).strip()

def adapt(cid, n, question, solution):
    # 对原学案中的条件、点的归属和证明逻辑作局部订正。
    if (cid, n) == ('ch2', 12):
        solution = r"对 \(x\ne0\)，有 \(0\le |x\sin(1/x)|=|x|\cdot|\sin(1/x)|\le |x|\)。当 \(x\to0\) 时右端趋于零，故原式趋于零。"
    if (cid, n) == ('ch5', 7):
        question = r"对 \(x^3+y^3=3xy\) 隐式求导。有人想求 \((1,1)\) 处的切线斜率，请先判断问题是否成立。"
        solution = r"先代入原方程，左边为 \(1+1=2\)，右边为 \(3\)。点 \((1,1)\) 不在曲线上，因而谈不上该曲线在此处的切线。对曲线上的点，求导得 \(x^2+y^2y'=y+xy'\)，当 \(y^2\ne x\) 时 \(y'=\frac{y-x^2}{y^2-x}\)。"
    if (cid, n) == ('ch5', 10):
        question = r"设 \(f\) 在开区间 \(I\) 上连续且严格单调，在 \(a\in I\) 处可导并且 \(f'(a)\ne0\)。用差商证明反函数在 \(f(a)\) 处可导，并求导数。"
        solution = r"由连续性和严格单调性，反函数在 \(f(a)\) 处连续。令 \(y=f(x)\)，则 \(y\to f(a)\) 时 \(x\to a\)。对 \(y\ne f(a)\)，有 \(\frac{f^{-1}(y)-a}{y-f(a)}=\frac{1}{(f(x)-f(a))/(x-a)}\)。分母趋于非零的 \(f'(a)\)，故反函数导数为 \(1/f'(a)\)。"
    if (cid, n) == ('ch11', 10):
        question = question.replace('以恒速沿直线远离地面观测点',r'飞行时与地面观测点的水平距离正在增大，且 \(z>0\)')
    if (cid, n) == ('ch13', 11):
        solution = solution.replace('导数可能不存在的有限点', '导数可能非零的有限个例外点')
    if (cid, n) == ('ch26', 1):
        solution = r"\(x^2+6x+13=(x+3)^2+4\)。"
    if (cid, n) == ('ch1', 7):
        solution = solution.replace(r'\(t<1\)',r'\(0\le t<1\)')
    return question, solution

total = 0
for ch in index['chapters']:
    cid = ch['id']
    if not ch['exerciseCount']:
        continue
    sec = s.split('id="'+cid+'-分层练习">', 1)[1].split('<h2', 1)[0]
    qs = re.findall(r'id="ex-'+cid+r'-(\d+)" data-ex="[^"]+" data-grp="([ABC]) 组"><span class="ex-row"><span class="ex-text">(.*?)</span>', sec, re.S)
    blocks = re.findall('<details class="answer"><summary>(.*?)</summary><div class="answer-body">(.*?)</div></details>', sec, re.S)
    solutions = []
    for title, body in blocks:
        if '答案' not in title:
            continue
        if '<li>' in body:
            solutions.extend(clean(a) for a in re.findall('<li>(.*?)</li>', body, re.S))
        else:
            parts = re.split(r'<strong>(\d+)\.</strong>', body)
            for num, text in zip(parts[1::2], parts[2::2]):
                expected = [1,2,3,4,5,6,7,8,12,9,10,11] if cid == 'ch4' else range(1,len(qs)+1)
                assert int(num) == expected[len(solutions)], (cid, num)
                solutions.append(clean(text))
    assert len(qs) == len(solutions) > 0, cid
    ch['exercises'] = {g: [] for g in 'ABC'}
    for i, (num, grp, raw) in enumerate(qs, 1):
        assert int(num) == i and solutions[i-1], (cid, num)
        text = clean(raw)
        minutes = re.search(r'(\d+)\s*分钟', text)
        text, answer = adapt(cid, i, re.sub('^（[^）]*）', '', text), solutions[i-1])
        ch['exercises'][grp].append(dict(num=i, text=text, minutes=int(minutes[1]) if minutes else 0, solution=answer))
    ch['exerciseCount'] = len(qs)
    total += len(qs)
    if 'id="'+cid+'-常见错误与辨析">' in s:
        pit = s.split('id="'+cid+'-常见错误与辨析">',1)[1].split('<h2',1)[0]
        items = [clean(v) for v in re.findall('<li>(.*?)</li>', pit, re.S)]
        if items:
            ch['commonPitfalls'] = items[:3]
    for item in ch['sections']:
        item['title'] = html.unescape(item['title'])
    for i, fig in enumerate(ch['figs'],1):
        fig['caption'] = re.sub(r'^图\s*\d+-\d+', f"图 {ch['chapter']}-{i}", fig['caption'])

index['totalExercises'] = total
index['generatedAt'] = '2026-12-12'
print('练习与解法', total, list(index.keys()))
(root / 'study_guide_index.json').write_text(json.dumps(index, ensure_ascii=False,indent=2), encoding='utf8')
(root / 'study-guide-index.js').write_text('// MIT 18.01 中文学案，来源及本地订正见 README.md\nwindow.STUDY_GUIDE_INDEX = '+json.dumps(index,ensure_ascii=False)+';\n',encoding='utf8')

