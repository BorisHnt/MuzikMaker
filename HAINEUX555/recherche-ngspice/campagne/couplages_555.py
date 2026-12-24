import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import couplages as c
import campagne as lab
lab.write_rows("couplages-555.csv",c.oscillators())
