"""시험 화면과 결과 파일을 로그에 base64로 남긴다. 사용법: print_files.py 파일..."""
import base64, pathlib, sys

for f in map(pathlib.Path, sys.argv[1:]):
    print(f"===FILE {f.name}")
    b = base64.b64encode(f.read_bytes()).decode()
    for i in range(0, len(b), 2000):
        print("===DATA " + b[i : i + 2000])
    print("===END")
