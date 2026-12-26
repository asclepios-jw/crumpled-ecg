#!/bin/sh
# PTB-XL 1.0.3과 PTB-XL+ 1.0.1의 표만 받는다(이어받기). PhysioNet이 안내하는 공개 저장소
d="$(dirname "$0")/../data/raw"; mkdir -p "$d"; cd "$d" || exit 1
for f in ptb-xl/1.0.3/ptbxl_database.csv ptb-xl/1.0.3/SHA256SUMS.txt ptb-xl/1.0.3/LICENSE.txt ptb-xl-plus/1.0.1/features/12sl_features.csv ptb-xl-plus/1.0.1/features/unig_features.csv ptb-xl-plus/1.0.1/features/ecgdeli_features.csv ptb-xl-plus/1.0.1/features/feature_description.csv ptb-xl-plus/1.0.1/SHA256SUMS.txt ptb-xl-plus/1.0.1/LICENSE.txt; do
  o=$(echo $f | sed 's#/1.0.[0-9]##;s#/#__#g')
  curl -sfL -C - --retry 20 --retry-all-errors -o "$o" "https://physionet-open.s3.amazonaws.com/$f" &
done; wait; ls -l
