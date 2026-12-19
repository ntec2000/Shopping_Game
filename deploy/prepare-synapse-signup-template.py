#!/usr/bin/env python3
"""실제 Synapse 기본 템플릿을 보존하며 가입 아이디 안내를 추가한다."""

import argparse
import re
from pathlib import Path


NOTICE = (
    '<p lang="ko" role="note">'
    '아래 아이디를 원하는 아이디로 변경할 수 있습니다. '
    '가입 후에는 변경할 수 없으니 확인해 주세요.'
    '</p>'
)


def prepare(source: str) -> str:
    if NOTICE in source:
        raise ValueError("안내 문구가 이미 있습니다.")
    matches = list(re.finditer(r"<body(?:\s[^>]*)?>", source, re.IGNORECASE))
    if len(matches) != 1:
        raise ValueError("기본 템플릿의 body 태그를 확인할 수 없습니다.")
    pos = matches[0].end()
    return source[:pos] + "\n" + NOTICE + "\n" + source[pos:]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    result = prepare(args.source.read_text(encoding="utf-8"))
    with args.destination.open("x", encoding="utf-8", newline="") as output:
        output.write(result)
    print("후보 템플릿 생성 완료:", args.destination)


if __name__ == "__main__":
    main()
