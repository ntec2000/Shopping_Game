#!/usr/bin/env python3
"""Synapse 설정 사본에 까까바톡 복귀 URL만 허용하는 후보를 만든다."""
import argparse
import os
import re
from pathlib import Path

RETURN_PREFIX = 'https://kkakkabatalk.com/?kkb_sso='


def prepare(text: str) -> str:
    # 기존 SSO 설정을 추측해 덮어쓰지 않는다. 서버 설정을 별도로 확인해야 한다.
    if re.search(r'(?m)^sso\s*:', text):
        raise ValueError('기존 sso 설정이 있어 자동 변경을 중단했습니다.')
    return text.rstrip() + '\n\nsso:\n  client_whitelist:\n    - "' + RETURN_PREFIX + '"\n'


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    result = prepare(args.source.read_text(encoding='utf-8'))
    # 새 파일만 생성하고 기존 파일을 덮어쓰지 않는다.
    fd = os.open(args.destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as output:
        output.write(result)
    print('후보 설정 생성 완료; 검증 전 적용하거나 재시작하지 마세요.')


if __name__ == '__main__':
    main()
