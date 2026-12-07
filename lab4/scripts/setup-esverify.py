"""Prepare the pinned local solver; no project data is transmitted."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE_NAME = 'z3-4.6.0-x64-win.zip'
ARCHIVE_SHA256 = 'd1dc7f6ae0a053ee490aa6899cdae52631d46d4f22993acd732d6835523c3ce1'
ASSET = 'https://api.github.com/repos/Z3Prover/z3/releases/assets/5658706?download=1'
parser = argparse.ArgumentParser()
parser.add_argument('--archive', type=Path, help='Optional existing official release archive')
args = parser.parse_args()
if sys.platform != 'win32' or os.environ.get('PROCESSOR_ARCHITECTURE', '').lower() not in {'amd64', 'arm64'}:
    raise SystemExit('This pinned setup supports Windows x64 (including x64 emulation) only.')

tools = ROOT / '.tools'
tools.mkdir(exist_ok=True)
archive = tools / ARCHIVE_NAME
if args.archive:
    source = args.archive.resolve(strict=True)
    if source != archive.resolve():
        shutil.copyfile(source, archive)
if not archive.exists():
    request = urllib.request.Request(ASSET, headers={
        'User-Agent': 'ticketing-lab4-esverify-setup', 'Accept': 'application/octet-stream'})
    with urllib.request.urlopen(request, timeout=45) as response, archive.open('wb') as target:
        shutil.copyfileobj(response, target)
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
if digest != ARCHIVE_SHA256:
    raise SystemExit('Solver archive checksum mismatch; no extraction performed. Remove the incomplete archive and retry.')

solver = tools / 'z3-4.6.0-x64-win/bin/z3.exe'
# The official release includes its Visual C++ 2012 and OpenMP runtime DLLs.
# A hosted runner need not have them installed globally; keep them beside z3.exe.
runtime_files = ['z3.exe', 'libz3.dll', 'msvcp110.dll', 'msvcr110.dll', 'vcomp110.dll']
with zipfile.ZipFile(archive) as release:
    for filename in runtime_files:
        name = 'z3-4.6.0-x64-win/bin/' + filename
        target = (tools / name).resolve()
        if not target.is_relative_to(tools.resolve()):
            raise SystemExit('Invalid extraction path')
        release.extract(name, tools)
try:
    version = subprocess.check_output([str(solver), '-version'], text=True).strip()
except subprocess.CalledProcessError as error:
    status = error.returncode & 0xFFFFFFFF
    raise SystemExit(
        f'Z3 startup failed: Windows status 0x{status:08X}. '
        'Check the runtime DLLs beside z3.exe; no verification has run.'
    ) from error
if not version.startswith('Z3 version 4.6.0'):
    raise SystemExit('Unexpected solver version')

# Upstream 0.26.6 skips LF but not CR when parsing solver models on Windows.
package = ROOT / 'node_modules/esverify/package.json'
if json.loads(package.read_text(encoding='utf-8'))['version'] != '0.26.6':
    raise SystemExit('esverify must be installed from the lockfile at version 0.26.6')
utility = package.parent / 'build/main/util.js'
text = utility.read_text(encoding='utf-8')
anchor = 'function parseSExpr(input) {'
patch = "\n    input = input.replace(/\\r/g, ''); // lab4: normalize solver CRLF only"
if 'lab4: normalize solver CRLF only' not in text:
    if text.count(anchor) != 1:
        raise SystemExit('Unexpected esverify parser layout; patch not applied')
    utility.write_text(text.replace(anchor, anchor + patch, 1), encoding='utf-8')
print(version)
print('Bundled runtime DLLs extracted beside z3.exe: msvcp110.dll, msvcr110.dll, vcomp110.dll.')
print('esverify 0.26.6 ready; local solving; checksum verified; CRLF parser compatibility applied.')
