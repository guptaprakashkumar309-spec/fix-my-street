import os
import sys

# Ensure project root is on sys.path for Vercel Python runtime
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app
