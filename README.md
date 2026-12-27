# 구겨진 심전도 되살리기

종이 심전도 사진에서 파형을 디지털 신호로 되살리고, 기울기·그림자·구김·흐림이 심박수와 QRS 폭을 얼마나 틀리게 하는지 잰 실험입니다. 서버 없이 `index.html`을 열면 됩니다. **진단 도구가 아닙니다.**

사진은 모두 PTB-XL의 신호로 만든 합성 사진입니다. 실제로 인쇄해 찍은 사진으로는 아직 확인하지 않았습니다.

## 직접 찍은 사진으로 해 보기

페이지의 "내 사진으로 해 보기"에 넣으면 브라우저 안에서 바로 되살립니다. 파이썬으로 하려면:

```
uv sync
sh tools/fetch_tables.sh          # PTB-XL의 표 (data/raw/)
uv run python tools/fetch.py dev  # 용지 세 장의 원래 신호가 든 묶음
uv run python tools/my_photo.py 사진.jpg 7357
```

`print/ecg_print.pdf`를 A4 가로, 실제 크기(100%)로 인쇄합니다. 격자 전체가 나오게 찍습니다. 옆이나 거꾸로 찍어도 됩니다. 7357은 용지에 적힌 기록 번호입니다.

## 비어 있는 유도가 있는 종이

재지 않은 유도가 빈칸이면 그 칸을 빼고 잽니다. 페이지는 어느 유도를 빈칸으로 보았는지 알려 줍니다. 이 규칙은 `실험계획_v10.md`의 평가를 마친 뒤에 넣었습니다. `results/`와 페이지의 표는 규칙을 넣기 전 코드로 낸 것이라, 심하게 망가진 사진에서는 다시 계산한 값이 조금 다를 수 있습니다.

## 다시 계산하기

방법과 지표는 결과를 보기 전에 `실험계획*.md`에 적었습니다. 마지막 평가는 [실험계획_v10.md](실험계획_v10.md)입니다.

```
uv run python tools/fetch.py hold3
uv run python tools/run_eval.py hold3 results/again.jsonl
uv run python tools/summarize.py hold3 results/again.jsonl results/again_summary.json
```

## 이용 조건

심전도 신호와 그것으로 만든 그림은 PTB-XL 1.0.3과 PTB-XL+ 1.0.1(둘 다 CC BY 4.0)에서 왔습니다. 글꼴은 SIL Open Font License 1.1입니다. 전문은 [LICENSES.txt](LICENSES.txt)에 있습니다.
