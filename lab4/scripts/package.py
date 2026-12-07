"""Produce reviewable course layout. Does not stage, commit or push Git changes."""
import argparse
import hashlib
import json
import shutil
import zipfile
from datetime import datetime
from pathlib import Path

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--student-id',default='学号')
parser.add_argument('--student-name',default='姓名')
parser.add_argument('--report-pdf', default='实验报告.pdf', help='PDF filename inside the private report directory')
parser.add_argument('--report-dir', type=Path, required=True,
                    help='Private report directory outside the Git repository')
parser.add_argument('--output-dir', type=Path, required=True,
                    help='Private submission output directory outside the Git repository')
args=parser.parse_args()
repository=root.parent.resolve()
report_directory=args.report_dir.resolve()
output_directory=args.output_dir.resolve()
for directory in [report_directory, output_directory]:
    if directory.is_relative_to(repository):
        raise ValueError('Report and submission paths must stay outside the Git repository')
if Path(args.report_pdf).name != args.report_pdf or not args.report_pdf.endswith('.pdf'):
    raise ValueError('Report PDF must be a filename inside the private report directory')
for filename in [args.report_pdf,'实验报告.md']:
    if not (report_directory/filename).is_file():
        raise FileNotFoundError(report_directory/filename)
for value in [args.student_id,args.student_name]:
    if any(c in value for c in '<>:"/\\|?*') or value in ['.','..']:
        raise ValueError('Invalid identity filename')
name=f'实验4_{args.student_id}_{args.student_name}'
out=output_directory/datetime.now().strftime('%Y%m%d-%H%M%S')
folder=out/name
folder.mkdir(parents=True,exist_ok=False)
shutil.copy2(report_directory/args.report_pdf,folder/'实验报告.pdf')
shutil.copy2(report_directory/'实验报告.md',folder/'实验报告_可编辑.md')
project=folder/'project'
app=project/'lab3'
app.mkdir(parents=True)
for entry in ['src','public','scripts','tests','package.json','package-lock.json','eslint.config.mjs',
              '.prettierrc.json','.prettierignore','README.md','启动系统.cmd']:
    p=root.parent/'lab3'/entry
    if p.is_dir(): shutil.copytree(p,app/entry)
    else: shutil.copy2(p,app/entry)
shutil.copytree(root,project/'lab4',ignore=shutil.ignore_patterns('node_modules','output','report','.tools','.coverage','__pycache__'))
shutil.copytree(root.parent/'.github',project/'.github')
shutil.copy2(root.parent/'requirements.md',project/'requirements.md')
shutil.copy2(root.parent/'.gitignore',project/'.gitignore')
shutil.copytree(root/'analyze',folder/'analyze')
test=folder/'test'
shutil.copytree(root/'test',test/'用例源码')
shutil.copytree(root/'scripts',test/'执行脚本')
shutil.copytree(root/'evidence',test/'evidence')
(test/'README.md').write_text('本目录为测试记录与源码查阅副本。可执行目录是 ../project/lab4，避免相对导入路径歧义。\n进入project后对lab3和lab4安装npm依赖，进入project/lab4执行npm run verify。\n',encoding='utf-8')
shutil.copy2(root/'修改清单_待审核.md',folder/'修改清单_待审核.md')
(folder/'待审核与CI说明.txt').write_text('当前为本地待审核预览材料包。学号姓名需本人填写；报告待本人审阅。\nGit内容未提交、未推送，GitHub Actions线上成功截图待授权上传后真实获取。\n正式提交前请补齐该截图与身份，重新生成最终ZIP。\n',encoding='utf-8')
manifest=[]
for file in sorted(folder.rglob('*')):
    if file.is_file():
        manifest.append({'path':file.relative_to(folder).as_posix(),'bytes':file.stat().st_size,
                         'sha256':hashlib.sha256(file.read_bytes()).hexdigest()})
(folder/'MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
archive=out/(name+'_待审核.zip')
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED) as z:
    for file in folder.rglob('*'):
        if file.is_file(): z.write(file,file.relative_to(out))
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    assert any('/project/.github/workflows/ci.yml' in n for n in z.namelist())
    assert not any('/project/lab4/report/' in n for n in z.namelist())
print(archive)
