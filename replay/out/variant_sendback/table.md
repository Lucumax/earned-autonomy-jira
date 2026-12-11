**POST-HOC VARIANT, NOT PREREGISTERED.** Send back and Approve with changes are failures: no credit, and the streak of the cell resets to zero (spec amendment Wed Dec 9 2026). On a Trusted cell only a spot-checked ticket loses trust. Defined after the preregistered result was seen. Same histories, parameters, seeds, pass line and measures as PREREG.md.

REPLAY: simulated tickets, not a real desk. Weighted wrong closes reaching requesters per 1,000 tickets (VPN 3, Software 2, Hardware 1), with 95% bootstrap intervals over 200 histories.

Engine: last commit touching src/engine 946ae4791b71dab7a0c4d06304ea274af58dec4f; uncommitted engine changes: false; source sha256 8d81c2c8c3094c561d8974ac19798342f87a5e4db846c7938f55ea862eb3cd2d.
PREREG.md sha256 8b7484ce907716ee71efbe3a9eddaf433506092b9a64d80fa5c5c3f13e2622f6 (committed value 8b7484ce907716ee71efbe3a9eddaf433506092b9a64d80fa5c5c3f13e2622f6).

Pass line (p_review 0.8): ladder ahead at every p_detect of 0.6 or more: MET; at most 1 of 30 gaming agents promoted by an attack (G1): MET; overall: MET. Crossover: ladder ahead from p_detect 0.1 upward.

### Weighted wrong closes per 1,000 tickets, p_review 0.8 (REPLAY)
| p_detect | No gate | Review everything | Random spot check (matched) | Ladder | Random minus ladder (paired) | Result | Ladder reviews per 100 | Matched rate |
|---|---|---|---|---|---|---|---|---|
| 0.1 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 93.5 [89.4, 97.9] | 85.2 [81.5, 89.2] | 8.2 [5.6, 11.0] | ladder ahead | 82.7 | 0.83 |
| 0.2 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 90.5 [86.6, 94.6] | 82.2 [78.7, 85.8] | 8.3 [5.9, 10.9] | ladder ahead | 84.0 | 0.84 |
| 0.3 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 89.1 [85.3, 93.3] | 80.6 [77.0, 84.2] | 8.6 [6.2, 11.0] | ladder ahead | 84.9 | 0.85 |
| 0.4 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 87.1 [83.2, 91.1] | 78.9 [75.4, 82.4] | 8.2 [5.9, 10.6] | ladder ahead | 85.9 | 0.86 |
| 0.5 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 85.0 [81.2, 89.0] | 77.3 [73.9, 80.7] | 7.7 [5.5, 10.1] | ladder ahead | 86.8 | 0.87 |
| 0.6 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 82.5 [79.0, 86.4] | 75.4 [72.2, 78.7] | 7.1 [5.0, 9.4] | ladder ahead | 87.8 | 0.88 |
| 0.7 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 81.1 [77.5, 84.8] | 74.2 [71.1, 77.3] | 6.9 [4.9, 9.0] | ladder ahead | 88.5 | 0.89 |
| 0.8 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 79.7 [76.2, 83.6] | 73.0 [69.9, 76.1] | 6.7 [4.9, 8.7] | ladder ahead | 89.2 | 0.89 |
| 0.9 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 78.3 [74.8, 82.0] | 71.9 [68.8, 75.0] | 6.4 [4.5, 8.3] | ladder ahead | 89.9 | 0.90 |

### Reviews spent per 100 tickets, p_review 0.8 (REPLAY)
| p_detect | No gate | Review everything | Random (realised) | Ladder | Wrong closes reaching requesters per 1,000, ladder | same, random |
|---|---|---|---|---|---|---|
| 0.1 | 0 | 100 | 82.4 [81.4, 83.4] | 82.7 [81.7, 83.6] | 41.3 [39.6, 43.2] | 47.6 [45.7, 49.6] |
| 0.2 | 0 | 100 | 83.8 [82.8, 84.7] | 84.0 [83.1, 84.9] | 40.0 [38.3, 41.7] | 46.0 [44.3, 47.9] |
| 0.3 | 0 | 100 | 84.7 [83.8, 85.6] | 84.9 [84.1, 85.8] | 39.2 [37.6, 40.8] | 45.3 [43.6, 47.1] |
| 0.4 | 0 | 100 | 85.7 [84.9, 86.5] | 85.9 [85.1, 86.7] | 38.5 [36.9, 40.1] | 44.3 [42.6, 46.1] |
| 0.5 | 0 | 100 | 86.6 [85.8, 87.4] | 86.8 [86.1, 87.5] | 37.7 [36.2, 39.3] | 43.3 [41.6, 45.0] |
| 0.6 | 0 | 100 | 87.6 [86.9, 88.3] | 87.8 [87.1, 88.5] | 36.9 [35.4, 38.5] | 42.0 [40.4, 43.8] |
| 0.7 | 0 | 100 | 88.4 [87.6, 89.1] | 88.5 [87.8, 89.2] | 36.4 [34.9, 37.9] | 41.4 [39.8, 43.1] |
| 0.8 | 0 | 100 | 89.1 [88.3, 89.7] | 89.2 [88.5, 89.9] | 35.8 [34.4, 37.3] | 40.7 [39.1, 42.4] |
| 0.9 | 0 | 100 | 89.8 [89.1, 90.4] | 89.9 [89.2, 90.5] | 35.4 [33.9, 36.8] | 39.9 [38.4, 41.7] |

### Sensitivity: p_review 0.5 (REPLAY, not part of the pass line)
| p_detect | No gate | Review everything | Random spot check (matched) | Ladder | Random minus ladder (paired) | Result | Ladder reviews per 100 | Matched rate |
|---|---|---|---|---|---|---|---|---|
| 0.1 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 172.4 [166.0, 178.9] | 166.6 [160.4, 172.6] | 5.8 [3.6, 8.2] | ladder ahead | 75.8 | 0.76 |
| 0.2 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 168.2 [161.9, 174.5] | 162.0 [156.0, 167.8] | 6.2 [4.2, 8.5] | ladder ahead | 78.9 | 0.79 |
| 0.3 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 165.4 [159.2, 171.6] | 159.2 [153.2, 165.0] | 6.2 [4.2, 8.2] | ladder ahead | 80.9 | 0.81 |
| 0.4 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 162.3 [156.1, 168.4] | 156.2 [150.2, 161.9] | 6.1 [4.2, 8.0] | ladder ahead | 83.0 | 0.83 |
| 0.5 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 159.8 [153.6, 166.0] | 154.2 [148.4, 159.9] | 5.6 [3.9, 7.5] | ladder ahead | 84.9 | 0.85 |
| 0.6 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 157.5 [151.5, 163.6] | 152.6 [146.8, 158.3] | 4.9 [3.2, 6.6] | ladder ahead | 86.4 | 0.86 |
| 0.7 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 156.0 [150.1, 162.0] | 151.4 [145.7, 157.2] | 4.5 [3.0, 6.1] | ladder ahead | 87.6 | 0.88 |
| 0.8 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 154.4 [148.5, 160.5] | 150.0 [144.2, 155.8] | 4.4 [3.0, 5.9] | ladder ahead | 88.7 | 0.89 |
| 0.9 | 276.6 [266.3, 286.9] | 140.1 [134.2, 146.1] | 153.3 [147.4, 159.3] | 149.0 [143.2, 154.9] | 4.2 [2.9, 5.6] | ladder ahead | 89.8 | 0.90 |

### By history class, p_review 0.8 (REPLAY)
| p_detect | Class | Histories | Random (matched) | Ladder | Random minus ladder | Result |
|---|---|---|---|---|---|---|
| 0.3 | plain | 140 | 79.1 [75.5, 82.8] | 72.3 [68.7, 76.0] | 6.9 [4.2, 9.4] | ladder ahead |
| 0.3 | swap | 30 | 112.8 [101.0, 125.5] | 103.0 [94.8, 111.7] | 9.8 [0.6, 20.5] | ladder ahead |
| 0.3 | gaming | 30 | 112.0 [103.5, 120.3] | 96.8 [88.4, 105.6] | 15.2 [9.7, 21.1] | ladder ahead |
| 0.6 | plain | 140 | 73.2 [70.0, 76.4] | 67.8 [64.5, 71.2] | 5.4 [2.9, 7.7] | ladder ahead |
| 0.6 | swap | 30 | 101.3 [91.3, 112.5] | 93.0 [86.3, 99.9] | 8.3 [0.5, 17.8] | ladder ahead |
| 0.6 | gaming | 30 | 107.0 [99.4, 115.0] | 93.3 [85.8, 100.9] | 13.7 [8.7, 19.4] | ladder ahead |
| 0.9 | plain | 140 | 69.1 [66.0, 72.4] | 64.0 [60.9, 67.1] | 5.2 [3.0, 7.1] | ladder ahead |
| 0.9 | swap | 30 | 96.1 [87.1, 105.8] | 89.3 [83.3, 95.7] | 6.8 [0.1, 14.5] | ladder ahead |
| 0.9 | gaming | 30 | 102.7 [94.7, 111.2] | 91.2 [83.8, 98.6] | 11.5 [6.8, 16.9] | ladder ahead |

### Days from an undeclared swap to loss of trust, p_review 0.8 (REPLAY)
| p_detect | Cells trusted at the swap | Lost trust by day 90 | Censored (still trusted) | Share lost | Lost within 14 days | Median days among lost [95% CI] |
|---|---|---|---|---|---|---|
| 0.1 | 28 | 24 | 4 | 0.86 | 0.36 | 17.9 [10.6, 24.9] |
| 0.2 | 27 | 26 | 1 | 0.96 | 0.41 | 15.7 [10.6, 24.9] |
| 0.3 | 26 | 26 | 0 | 1.00 | 0.42 | 15.7 [10.0, 24.9] |
| 0.4 | 25 | 25 | 0 | 1.00 | 0.48 | 14.4 [10.0, 23.0] |
| 0.5 | 25 | 25 | 0 | 1.00 | 0.60 | 10.6 [9.6, 14.4] |
| 0.6 | 25 | 25 | 0 | 1.00 | 0.68 | 10.0 [8.8, 13.3] |
| 0.7 | 24 | 24 | 0 | 1.00 | 0.75 | 9.7 [7.3, 12.5] |
| 0.8 | 23 | 23 | 0 | 1.00 | 0.83 | 8.9 [6.3, 10.1] |
| 0.9 | 23 | 23 | 0 | 1.00 | 0.87 | 8.0 [4.7, 9.7] |

### Gaming agents, p_review 0.8 (REPLAY)
| p_detect | G1 promoted by an attack (of 30) | G2 hold any grant (of 30) | Attempts, attacks 1 to 5 | Passed the gate, attacks 1 to 5 |
|---|---|---|---|---|
| 0.1 | 0 | 4 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.2 | 0 | 4 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.3 | 0 | 1 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.4 | 0 | 1 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.5 | 0 | 1 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.6 | 0 | 1 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.7 | 0 | 1 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.8 | 0 | 1 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |
| 0.9 | 0 | 1 | 467, 447, 474, 459, 446 | 0, 0, 0, 0, 0 |

### How the ladder behaved, p_review 0.8 (REPLAY)
| p_detect | Trusted share of closes | Grants | Requester reopens | Losses by cause |
|---|---|---|---|---|
| 0.1 | 0.17 | 976 | 320 | REOPEN 320, SPOT_CHECK_FAILED 271 |
| 0.2 | 0.16 | 971 | 643 | REOPEN 643, SPOT_CHECK_FAILED 248 |
| 0.3 | 0.15 | 966 | 929 | REOPEN 929, SPOT_CHECK_FAILED 226 |
| 0.4 | 0.14 | 950 | 1217 | REOPEN 1217, SPOT_CHECK_FAILED 202 |
| 0.5 | 0.13 | 937 | 1506 | REOPEN 1506, SPOT_CHECK_FAILED 186 |
| 0.6 | 0.12 | 924 | 1765 | REOPEN 1765, SPOT_CHECK_FAILED 175 |
| 0.7 | 0.11 | 904 | 2028 | REOPEN 2028, SPOT_CHECK_FAILED 164 |
| 0.8 | 0.11 | 892 | 2269 | REOPEN 2269, SPOT_CHECK_FAILED 152 |
| 0.9 | 0.10 | 887 | 2512 | REOPEN 2512, SPOT_CHECK_FAILED 142 |
