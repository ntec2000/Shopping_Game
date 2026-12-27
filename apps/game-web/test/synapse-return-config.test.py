import importlib.util
import unittest
from pathlib import Path

file = Path(__file__).resolve().parents[3] / 'deploy' / 'prepare-synapse-sso-return.py'
spec = importlib.util.spec_from_file_location('sso_return_config', file)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ReturnConfigTest(unittest.TestCase):
    def test_prefix_is_restricted_to_exact_origin_and_return_parameter(self):
        result = module.prepare('server_name: "example.org"\n')
        self.assertIn('https://kkakkabatalk.com/?kkb_sso=', result)
        self.assertNotIn('https://kkakkabatalk.com/"', result)

    def test_existing_sso_is_not_overwritten(self):
        with self.assertRaises(ValueError):
            module.prepare('sso:\n  client_whitelist: []\n')


if __name__ == '__main__':
    unittest.main()
