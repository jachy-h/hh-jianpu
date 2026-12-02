import unittest

import cv2
import numpy as np

from recognition_input import beam_segments


class BeamSegmentsTest(unittest.TestCase):
    def test_keeps_a_thin_continuous_line_with_a_small_slope(self):
        ink = np.zeros((90, 170), dtype=np.uint8)
        cv2.line(ink, (20, 46), (100, 53), 1, 1)
        spans = beam_segments(ink, 27)
        self.assertTrue(any(left <= 30 and right >= 90 and y2 > y1
                            for left, y1, right, y2 in spans))

    def test_leaves_two_independent_lines_separate(self):
        ink = np.zeros((90, 170), dtype=np.uint8)
        cv2.line(ink, (20, 46), (56, 49), 1, 1)
        cv2.line(ink, (61, 50), (100, 53), 1, 1)
        spans = beam_segments(ink, 27)
        self.assertFalse(any(left <= 30 and right >= 90 for left, _, right, _ in spans))


if __name__ == '__main__':
    unittest.main()
