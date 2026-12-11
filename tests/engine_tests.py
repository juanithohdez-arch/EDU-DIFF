"""Pruebas de aceptación del motor. Ejecutar con python -B -m unittest engine_tests."""

import unittest

import sympy as sp

from engine import dispatch


class EngineAcceptanceTests(unittest.TestCase):
    def solve(self, equation, method='auto', conditions=None):
        result = dispatch('solve', {'equation': equation, 'method': method, 'conditions': conditions})
        self.assertTrue(result['solutions'])
        self.assertTrue(all(solution['verified'] for solution in result['solutions']), result['solutions'])
        return result

    def verify(self, equation, solution, **options):
        return dispatch('verify', {'equation': equation, 'solution': solution, **options})

    def test_separable_leibniz_and_latex(self):
        for equation in ("y' = 2xy", 'dy/dx = 2*x*y', r'\frac{dy}{dx}=2xy'):
            with self.subTest(equation=equation):
                result = self.solve(equation)
                self.assertEqual(result['method'], 'separable')
                self.assertEqual(self.verify(equation, r'y=C e^{x^2}', general=True)['status'], 'correct')
        self.solve("y'=2xy", conditions=[{'x': 0, 'order': 0, 'value': 3}])

    def test_logistic_equilibria(self):
        result = self.solve("y'=y(1-y)")
        self.assertEqual({candidate['expression'] for candidate in result['solutions'] if candidate['kind']=='equilibrium'}, {'0', '1'})
        self.assertEqual(self.verify("y'=y(1-y)", '1')['status'], 'particular')
        self.assertEqual(self.verify("y'=y(1-y)", '0')['status'], 'particular')

    def test_first_order_linear(self):
        equation = "y'+2y=e^x"
        self.solve(equation)
        self.assertEqual(self.verify(equation, 'e^x/3+C*e^(-2x)', general=True)['status'], 'correct')

    def test_exact_implicit(self):
        equation = '(2xy+1) dx + x² dy = 0'
        self.solve(equation)
        result = self.verify(equation, 'x²y+x=C')
        self.assertEqual(result['status'], 'correct')
        self.assertEqual(result['residual']['text'], '0')

    def test_constant_roots(self):
        cases = {
            "y''-3y'+2y=0": 'C1*e^x+C2*e^(2x)',
            "y''-4y'+4y=0": '(C1+C2*x)*e^(2x)',
            "y''+4y=0": 'C1*cos(2x)+C2*sin(2x)',
            "y'''+y'=x": 'C1+C2*cos(x)+C3*sin(x)+x^2/2',
        }
        for equation, solution in cases.items():
            with self.subTest(equation=equation):
                self.solve(equation)
                self.assertEqual(self.verify(equation, solution, general=True)['status'], 'correct')

    def test_resonance(self):
        equation = "y''+y=cos(x)"
        self.solve(equation, 'undetermined')
        self.assertEqual(self.verify(equation, 'C1*cos(x)+C2*sin(x)+x*sin(x)/2', general=True)['status'], 'correct')

    def test_cauchy_euler_real_branches(self):
        equation = "x²y''-3xy'+4y=0"
        result = self.solve(equation)
        self.assertIn(r'x\ne 0', result['restrictions'])
        for domain in ([1, 3], [-3, -1]):
            with self.subTest(domain=domain):
                self.assertIn(self.verify(equation, 'x^2*(C1+C2*ln(abs(x)))', domain=domain)['status'], {'correct', 'particular'})

    def test_laplace_ivp(self):
        equation = "y''+y=0"
        conditions = [{'x': 0, 'order': 0, 'value': 1}, {'x': 0, 'order': 1, 'value': 0}]
        result = self.solve(equation, 'laplace', conditions)
        self.assertEqual(result['solutions'][0]['expression'], 'cos(x)')
        self.assertEqual(self.verify(equation, 'cos(x)', conditions=conditions)['status'], 'particular')

    def test_laplace_pair(self):
        forward = dispatch('laplace', {'expression': 't²'})
        self.assertEqual(forward['result']['text'], '2/s**3')
        self.assertIn('s > 0', forward['convergence']['text'])
        inverse = dispatch('inverse_laplace', {'expression': '1/(s²+4)'})
        self.assertIn('sin(2*t)', inverse['result']['text'])
        self.assertIn('/2', inverse['result']['text'])

    def test_system_residues(self):
        request = {'equations': ["x'=x+y", "y'=x-y"], 'variables': ['x', 'y']}
        result = dispatch('system', request)
        self.assertEqual(result['status'], 'correct')
        self.assertEqual([item['text'] for item in result['residuals']], ['0', '0'])
        checked = dispatch('verify_system', {**request, 'solutions': [s['expression'] for s in result['solutions']]})
        self.assertEqual(checked['status'], 'correct')

    def test_invalid_unsupported_and_incompatible(self):
        self.assertEqual(self.verify("y''-3y'+2y=0", 'e^(2x)')['status'], 'particular')
        self.assertEqual(self.verify("y''-3y'+2y=0", 'e^(3x)')['status'], 'incorrect')
        self.assertEqual(self.verify("y''-3y'+2y=0", 'e^(2x)', general=True)['status'], 'partial')
        self.assertEqual(self.verify("y'=0", 'x/x', domain=[-1, 1])['status'], 'invalid')
        self.assertEqual(self.verify("y'=0", 'x/x', conditions=[{'x': 0, 'value': 1}])['status'], 'partial')
        self.assertEqual(self.verify("y'=0", 'y²=-1')['status'], 'invalid')
        self.assertEqual(self.verify("y'=0", 'y²+C1²=-1')['status'], 'invalid')
        self.assertEqual(self.verify("y'=2/x", 'ln(x)+ln(-x)')['status'], 'invalid')
        for equation in ("y'''+=x", "__import__('os')", "y'=1/(x-x)", "y'''''+y=0", "y''=sin(y)"):
            with self.subTest(equation=equation):
                with self.assertRaises(ValueError):
                    dispatch('solve', {'equation': equation})
        with self.assertRaises(ValueError):
            self.solve("y'=0", conditions=[{'x': 0, 'value': 1}, {'x': 0, 'value': 2}])

    def test_procedure_and_wronskian(self):
        good = dispatch('equivalent', {'before': 'sin(x)^2+cos(x)^2', 'after': '1'})
        lost_root = dispatch('equivalent', {'before': 'x(x-1)=0', 'after': 'x-1=0'})
        derivative = dispatch('equivalent', {'before': 'x sin(x)', 'after': 'sin(x)+x cos(x)', 'operation': 'derivative'})
        wronskian = dispatch('wronskian', {'functions': ['1', 'x', 'x^2']})
        self.assertTrue(good['equivalent'])
        self.assertFalse(lost_root['equivalent'])
        self.assertTrue(derivative['equivalent'])
        self.assertEqual(wronskian['result']['text'], '2')

    def test_runge_kutta_and_euler(self):
        for method in ('euler', 'rk4'):
            with self.subTest(method=method):
                result = dispatch('solve', {'equation': "y'=y", 'method': method, 'conditions': [{'x': 0, 'value': 1}], 'max': 1, 'steps': 50})
                self.assertEqual(len(result['points']), 51)
                self.assertAlmostEqual(result['points'][-1][0], 1)
                self.assertLess(abs(result['points'][-1][1]-float(sp.E)), .03 if method=='euler' else 1e-6)

    def test_additional_solution_methods(self):
        self.solve("(2y) dx + x dy = 0", 'integrating_factor')
        self.solve("y'+y=x*y²", 'bernoulli')
        self.solve("y''+y=e^x", 'variation')
        self.solve("y''+y=cos(x)", 'annihilator')
        result = dispatch('solve', {'equation': "x²y''-2y=0", 'method': 'reduction', 'known_solution': 'x²'})
        self.assertTrue(result['solutions'][0]['verified'])

    def test_pde_classification(self):
        equations = {
            'u_xx+u_zz=0': 'elíptica',
            'u_t-u_xx=0': 'parabólica',
            '∂²u/∂t²=∂²u/∂x²': 'hiperbólica',
            r'\frac{\partial^2u}{\partial t^2}=\frac{\partial^2u}{\partial x^2}': 'hiperbólica',
        }
        for equation, category in equations.items():
            with self.subTest(equation=equation):
                self.assertEqual(dispatch('classify', {'equation': equation})['pde_type'], category)

    def test_numerical_compatibility_and_parameters(self):
        approximate = self.verify("y'=1", '1.001x', tolerance=.005)
        self.assertEqual(approximate['status'], 'compatible')
        algebraic = dispatch('equivalent', {'before': '2x²y+x', 'after': 'x*(2*x*y+1)', 'parameters': ['y']})
        self.assertTrue(algebraic['equivalent'])


if __name__ == '__main__':
    unittest.main()
