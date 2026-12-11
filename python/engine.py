"""Motor simbólico con gramática cerrada para las entradas del estudiante."""

import math
import re
from dataclasses import dataclass

import sympy as sp
from sympy.calculus.util import continuous_domain
from sympy.solvers.ode import classify_ode, dsolve


MAX_ORDER = 4
FUNCTIONS = {
    'exp': sp.exp, 'ln': sp.log, 'log': sp.log, 'sqrt': sp.sqrt,
    'sin': sp.sin, 'sen': sp.sin, 'cos': sp.cos, 'tan': sp.tan,
    'sinh': sp.sinh, 'senh': sp.sinh, 'cosh': sp.cosh, 'tanh': sp.tanh,
    'asin': sp.asin, 'arcsen': sp.asin, 'acos': sp.acos, 'atan': sp.atan,
    'abs': sp.Abs, 'Abs': sp.Abs, 'Heaviside': sp.Heaviside,
    'DiracDelta': sp.DiracDelta, 'sec': sp.sec, 'csc': sp.csc, 'cot': sp.cot,
}
NUMBER = re.compile(r'(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?')
METHODS = {
    'separable': 'Variables separables', 'linear': 'Lineal con factor integrante',
    'homogeneous_first': 'Homogénea de primer orden', 'exact': 'Ecuación exacta',
    'integrating_factor': 'Factor integrante para forma diferencial',
    'bernoulli': 'Sustitución de Bernoulli', 'constant': 'Ecuación característica',
    'undetermined': 'Coeficientes indeterminados', 'annihilator': 'Método del anulador',
    'variation': 'Variación de parámetros', 'euler_cauchy': 'Cauchy–Euler',
    'reduction': 'Reducción de orden', 'laplace': 'Transformada de Laplace (PVI en 0)',
    'euler': 'Euler explícito (numérico)', 'rk4': 'Runge–Kutta de orden 4 (numérico)',
}


def variable(value, default):
    value = value or default
    if not isinstance(value, str) or not re.fullmatch(r'[a-zA-Z]', value) or value in {'e', 'E', 'I', 'd'}:
        raise ValueError('Utiliza una letra para cada variable (salvo e, E, I o d).')
    return sp.Symbol(value, real=True)


def normalize(raw):
    if not isinstance(raw, str) or not raw.strip() or len(raw) > 360:
        raise ValueError('Introduce entre 1 y 360 caracteres matemáticos.')
    raw = raw.strip().strip('$')
    table = str.maketrans({'−': '-', '×': '*', '·': '*', '÷': '/', '′': "'", '’': "'", '″': "''", '‴': "'''", 'π': 'pi', 'ℯ': 'e'})
    raw = raw.translate(table)
    raw = re.sub(r'[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+', lambda m: '^(' + m[0].translate(str.maketrans('⁰¹²³⁴⁵⁶⁷⁸⁹⁻', '0123456789-')) + ')', raw)
    raw = re.sub(r'[₀₁₂₃₄₅₆₇₈₉]+', lambda m: m[0].translate(str.maketrans('₀₁₂₃₄₅₆₇₈₉', '0123456789')), raw)
    raw = re.sub(r'C_\{?(\d)\}?', r'C\1', raw)
    raw = re.sub(r'\\(?:left|right|,|;|!|quad|displaystyle)', '', raw)
    raw = raw.replace(r'\mathrm{d}', 'd').replace(r'\cdot', '*').replace(r'\times', '*').replace(r'\prime', "'")
    raw = re.sub(r'\^\{(\'+)\}', r'\1', raw)
    raw = re.sub(r'\\(?:d|t)?frac\s*\{(d(?:\^\{?\d\}?)?\s*[a-zA-Z])\}\s*\{(d\s*[a-zA-Z](?:\^\{?\d\}?)?)\}', r'\1/\2', raw)

    def group(pos):
        while pos < len(raw) and raw[pos].isspace():
            pos += 1
        if pos == len(raw) or raw[pos] != '{':
            raise ValueError('Las fracciones y raíces LaTeX requieren llaves.')
        level = 1
        for end in range(pos + 1, len(raw)):
            if raw[end] == '{':
                level += 1
            elif raw[end] == '}':
                level -= 1
                if level == 0:
                    return raw[pos + 1:end], end + 1
        raise ValueError('Falta una llave de cierre.')

    while match := re.search(r'\\(?:dfrac|tfrac|frac|sqrt)(?![A-Za-z])', raw):
        first, end = group(match.end())
        if match[0] == r'\sqrt':
            replacement = f'sqrt({first})'
        else:
            second, end = group(end)
            replacement = f'{first}/{second}' if first.lstrip().startswith('∂') and second.lstrip().startswith('∂') else f'(({first})/({second}))'
        raw = raw[:match.start()] + replacement + raw[end:]
        if len(raw) > 640:
            raise ValueError('La expresión supera el límite de complejidad.')
    raw = re.sub(r'\\(sin|sen|cos|tan|sinh|senh|cosh|tanh|exp|log|ln|pi|arcsin|arcsen|arccos|arctan)(?![A-Za-z])', r'\1', raw)
    raw = raw.replace('arcsin', 'asin').replace('arcsen', 'asin').replace('arccos', 'acos').replace('arctan', 'atan')
    raw = re.sub(r'\b(ln|log)\s*(\|[^|]+\|)', r'\1(\2)', raw)
    return raw.replace('{', '(').replace('}', ')')


class Parser:
    """Reconoce números, símbolos y operaciones construidos mediante APIs de SymPy."""

    def __init__(self, raw, symbols):
        self.names = {'e': sp.E, 'E': sp.E, 'pi': sp.pi, 'I': sp.I}
        self.names.update({f'C{i}': sp.Symbol(f'C{i}', real=True) for i in range(1, 7)})
        self.names['C'] = sp.Symbol('C', real=True)
        self.names.update(symbols)
        self.words = sorted(self.names.keys() | FUNCTIONS.keys(), key=lambda word: (-len(word), word))
        self.tokens = []
        self.domains = []
        self.pos = 0
        self.depth = 0
        i = 0
        while i < len(raw):
            char = raw[i]
            if char.isspace():
                i += 1
                continue
            if match := NUMBER.match(raw, i):
                token = match[0]
                if len(token) > 18 or ('e' in token.lower() and abs(int(token.lower().split('e')[1])) > 12):
                    raise ValueError('El número excede la precisión admitida.')
            elif char in '+-*/^()|':
                token = '**' if raw.startswith('**', i) else char
            else:
                token = next((word for word in self.words if raw.startswith(word, i)), None)
                if not token:
                    raise ValueError(f'Símbolo no admitido cerca de «{raw[i:i+12]}».')
            self.tokens.append(token)
            i += len(token)
            if len(self.tokens) > 115:
                raise ValueError('La expresión supera el límite de complejidad.')
        self.tokens.append('')

    def peek(self):
        return self.tokens[self.pos]

    def pop(self):
        token = self.peek()
        if token:
            self.pos += 1
        return token

    def require(self, token):
        if self.pop() != token:
            raise ValueError(f'Se esperaba «{token}».')

    def parse(self):
        value = self.sum()
        if self.peek():
            raise ValueError(f'Entrada inesperada «{self.peek()}».')
        if sp.count_ops(value) > 115 or value.has(sp.zoo, sp.nan, sp.oo, -sp.oo):
            raise ValueError('Expresión fuera de los límites admitidos o indefinida.')
        return value

    def sum(self):
        self.depth += 1
        if self.depth > 14:
            raise ValueError('Hay demasiados paréntesis anidados.')
        result = self.product()
        while self.peek() in ('+', '-'):
            token = self.pop()
            term = self.product()
            result = result + term if token == '+' else result - term
        self.depth -= 1
        return result

    def product(self):
        result = self.power()
        while True:
            token = self.peek()
            if token in ('*', '/'):
                self.pop()
                term = self.power()
                if token == '/':
                    self.domains.append((term, 'nonzero'))
                    result = result / term
                else:
                    result *= term
            elif token == '(' or token in self.names or token in FUNCTIONS or NUMBER.fullmatch(token):
                result *= self.power()
            else:
                return result

    def power(self, depth=0):
        if depth > 12:
            raise ValueError('Hay demasiadas potencias o signos consecutivos.')
        if self.peek() in ('+', '-'):
            token = self.pop()
            value = self.power(depth + 1)
            return value if token == '+' else -value
        value = self.atom()
        if self.peek() not in ('**', '^'):
            return value
        self.pop()
        exponent = self.power(depth + 1)
        if exponent.is_number and exponent.is_real and (exponent > 24 or exponent < -24) and value != sp.E:
            raise ValueError('Las potencias numéricas de bases algebraicas se limitan a exponente entre −24 y 24.')
        if exponent.is_number and sp.count_ops(exponent) > 5:
            raise ValueError('Simplifica el exponente numérico antes de continuar.')
        if value.is_Rational and max(abs(int(value.p)).bit_length(), int(value.q).bit_length()) > 400:
            raise ValueError('La potencia excede el tamaño máximo de los números admitidos.')
        if exponent.is_negative:
            self.domains.append((value, 'nonzero'))
        if exponent.is_Rational and exponent.q % 2 == 0:
            self.domains.append((value, 'nonnegative'))
        return value ** exponent

    def atom(self):
        token = self.pop()
        if token == '(':
            value = self.sum()
            self.require(')')
            return value
        if token == '|':
            value = self.sum()
            self.require('|')
            return sp.Abs(value)
        if token in FUNCTIONS:
            self.require('(')
            arg = self.sum()
            self.require(')')
            if token in {'log', 'ln'}:
                self.domains.append((arg, 'positive'))
            elif token == 'sqrt':
                self.domains.append((arg, 'nonnegative'))
            elif token in {'tan', 'sec'}:
                self.domains.append((sp.cos(arg), 'nonzero'))
            elif token in {'cot', 'csc'}:
                self.domains.append((sp.sin(arg), 'nonzero'))
            return FUNCTIONS[token](arg)
        if token in self.names:
            return self.names[token]
        if NUMBER.fullmatch(token):
            return sp.Rational(token)
        raise ValueError('Se esperaba un número, una variable o una función admitida.')


def parse_expression(raw, symbols):
    parser = Parser(normalize(raw), symbols)
    return parser.parse(), parser.domains


def pack(value):
    return {'text': str(value), 'latex': sp.latex(value)}


def step(title, operation, reason, after, before='', restriction='', verified=None):
    latex = lambda expression: expression if isinstance(expression, str) else sp.latex(expression)
    return {
        'title': title, 'operation': operation, 'reason': reason, 'before': latex(before),
        'after': latex(after), 'restriction': restriction, 'verified': verified,
    }


def equality(left, right):
    return sp.Eq(left, right, evaluate=False)


@dataclass
class Ode:
    x: sp.Symbol
    y: sp.Symbol
    derivatives: tuple
    raw: sp.Expr
    left: sp.Expr
    right: sp.Expr
    domains: list
    order: int
    differentials: tuple | None = None

    def function(self):
        return sp.Function(str(self.y))(self.x)

    def symbolic(self):
        f = self.function()
        return self.raw.xreplace({v: sp.diff(f, self.x, i) for i, v in enumerate(self.derivatives)})

    def explicit_rhs(self):
        derivative = self.derivatives[1]
        slope = sp.diff(self.raw, derivative)
        if self.order == 1 and not slope.has(derivative) and slope != 0:
            return sp.cancel(-self.raw.subs(derivative, 0) / slope)
        return None


def ode_from(payload):
    x = variable(payload.get('independent'), 'x')
    y = variable(payload.get('dependent'), 'y')
    if x == y:
        raise ValueError('La variable independiente y la función deben tener nombres distintos.')
    derivs = (y,) + tuple(sp.Symbol(str(y) + "'" * i, real=True) for i in range(1, MAX_ORDER + 1))
    symbols = {str(s): s for s in (x, *derivs)}
    raw = normalize(payload.get('equation'))
    if '∂' in raw or 'partial' in raw:
        raise ValueError('Esta entrada admite EDO. Consulta la lección y el laboratorio de EDP.')
    xv, yv = str(x), str(y)
    for n in reversed(range(2, MAX_ORDER + 1)):
        raw = re.sub(rf'd\^(?:\({n}\)|{n})\s*{yv}\s*/\s*d\s*{xv}\^(?:\({n}\)|{n})', str(derivs[n]), raw)
    raw = re.sub(rf'd\s*{yv}\s*/\s*d\s*{xv}', str(derivs[1]), raw)
    raw = re.sub(rf"({yv}'*)\(\s*{xv}\s*\)", r'\1', raw)
    dx, dy = sp.symbols('dx_temp dy_temp')
    symbols.update({f'd{xv}': dx, f'd{yv}': dy})
    sides = raw.split('=')
    if len(sides) > 2:
        raise ValueError('Escribe una sola igualdad. Usa los campos para las condiciones iniciales.')
    first, second = [Parser(side, symbols) for side in (sides[0], sides[1] if len(sides) == 2 else '0')]
    left, right = first.parse(), second.parse()
    expression = sp.expand(left - right)
    differential = None
    if expression.has(dx, dy):
        m, n = sp.diff(expression, dx), sp.diff(expression, dy)
        if m.has(dx, dy) or n.has(dx, dy) or expression.subs({dx: 0, dy: 0}) != 0 or n == 0:
            raise ValueError('Escribe la forma diferencial M dx + N dy = 0, con N no nulo.')
        differential = (m, n)
        left, right = m + n * derivs[1], sp.S.Zero
        expression = left
    order = max((i for i, derivative in enumerate(derivs) if i and expression.has(derivative)), default=0)
    if not order:
        raise ValueError('La entrada no contiene una EDO con derivadas de orden 1 a 4.')
    return Ode(x, y, derivs, expression, left, right, first.domains + second.domains, order, differential)


def coefficient_list(ode):
    terms = ode.derivatives[:ode.order + 1]
    zeroes = dict.fromkeys(terms, sp.S.Zero)
    coefficients = [sp.simplify(sp.diff(ode.raw, term)) for term in terms]
    if any(coefficient.has(*terms) for coefficient in coefficients):
        return None, None
    return coefficients, sp.simplify(-ode.raw.subs(zeroes))


def restrictions_of(ode):
    restrictions = list(ode.domains)
    leading = sp.diff(ode.raw, ode.derivatives[ode.order])
    if leading != 0 and not leading.has(*ode.derivatives[ode.order:]):
        restrictions.append((leading, 'nonzero'))
    return describe_domains(restrictions)


def describe_domains(domains):
    signs = {'nonzero': r'\ne 0', 'positive': '>0', 'nonnegative': r'\ge 0'}
    results = []
    for expression, condition in domains:
        if (condition == 'nonzero' and expression.is_nonzero) or (condition == 'positive' and expression.is_positive) or (condition == 'nonnegative' and expression.is_nonnegative):
            continue
        expression = sp.factor(expression)
        if condition == 'nonzero' and expression.is_Pow and expression.exp.is_positive:
            expression = expression.base
        restriction = sp.latex(expression) + signs[condition]
        if restriction not in results:
            results.append(restriction)
    return results


def expression_domains(*expressions):
    constraints = set()
    for expression in expressions:
        for node in sp.preorder_traversal(expression):
            if node.is_Pow:
                base, power = node.args
                if power.is_negative:
                    constraints.add((base, 'nonzero'))
                if power.is_Rational and power.q != 1:
                    constraints.add((base, 'nonnegative'))
            elif node.func == sp.log:
                constraints.add((node.args[0], 'positive'))
            elif node.func in {sp.tan, sp.sec}:
                constraints.add((sp.cos(node.args[0]), 'nonzero'))
            elif node.func in {sp.cot, sp.csc}:
                constraints.add((sp.sin(node.args[0]), 'nonzero'))
            elif node.func in {sp.asin, sp.acos}:
                constraints.add((1 - node.args[0]**2, 'nonnegative'))
            elif node.func in {sp.Heaviside, sp.DiracDelta}:
                constraints.add((node.args[0], 'nonzero'))
    return sorted(constraints, key=lambda rule: (str(rule[0]), rule[1]))


def first_order_form(ode):
    n = sp.diff(ode.raw, ode.derivatives[1])
    m = ode.raw.subs(ode.derivatives[1], 0)
    return sp.simplify(m), sp.simplify(n)


def differential_multiplier(ode):
    m, n = first_order_form(ode)
    difference = simplify(sp.diff(m, ode.y) - sp.diff(n, ode.x))
    if is_zero(difference):
        return None
    if n != 0:
        function_x = simplify(difference / n)
        if not function_x.has(ode.y):
            return ode.x, n, function_x
    if m != 0:
        function_y = simplify(-difference / m)
        if not function_y.has(ode.x):
            return ode.y, m, function_y
    return None


def method_info(ode, conditions=False, use_hints=True):
    x, y = ode.x, ode.y
    coefficients, forcing = coefficient_list(ode)
    linear = coefficients is not None
    constant = linear and all(not c.has(x) for c in coefficients)
    degree = None
    try:
        degree = sp.Poly(ode.raw, *ode.derivatives[1:ode.order + 1]).degree(ode.derivatives[ode.order])
    except sp.PolynomialError:
        pass
    methods = []
    rhs = ode.explicit_rhs()
    hints = ()
    separations = None
    hom_first = False
    if rhs is not None:
        separations = sp.separatevars(rhs, symbols=[x, y], dict=True)
        m, n = first_order_form(ode)
        v = sp.Dummy('v', real=True)
        hom_first = not sp.simplify(rhs.subs(y, v * x)).has(x)
        if sp.simplify(sp.diff(m, y) - sp.diff(n, x)) == 0:
            methods.append('exact')
        elif ode.differentials and differential_multiplier(ode):
            methods.append('integrating_factor')
        if separations:
            methods.append('separable')
        if linear:
            methods.append('linear')
        if hom_first:
            methods.append('homogeneous_first')
    if use_hints and (linear or ode.order == 1):
        try:
            hints = classify_ode(ode.symbolic(), ode.function())
        except (NotImplementedError, ValueError, TypeError):
            hints = ()
    if not linear and 'Bernoulli' in hints:
        methods.append('bernoulli')
    if ode.order >= 2 and linear:
        if constant and forcing == 0:
            methods.append('constant')
        if 'nth_linear_constant_coeff_undetermined_coefficients' in hints:
            methods.extend(('undetermined', 'annihilator'))
        if 'nth_linear_constant_coeff_variation_of_parameters' in hints and forcing != 0:
            methods.append('variation')
        if any(h.startswith('nth_linear_euler_eq_') for h in hints):
            methods.append('euler_cauchy')
        if constant:
            methods.append('laplace')
        if ode.order == 2 and forcing == 0:
            methods.append('reduction')
    if rhs is not None:
        methods.extend(('euler', 'rk4'))
    details = {
        'type': 'Ecuación diferencial ordinaria', 'order': ode.order, 'degree': degree,
        'linear': linear, 'homogeneous': (forcing == 0) if linear else (True if hom_first else None),
        'coefficients': ('constantes' if constant else 'variables') if linear else None,
        'has_conditions': bool(conditions), 'restrictions': restrictions_of(ode),
        'methods': [{'id': method, 'label': METHODS[method]} for method in methods],
        'explanation': 'El orden corresponde a la derivada de mayor orden. ' + (
            'La función y sus derivadas aparecen solo en forma lineal.' if linear else
            'La ecuación contiene una dependencia no lineal de la función o de alguna derivada.'),
    }
    return details, coefficients, forcing, separations, hints


def read_conditions(raw, x, order):
    if raw is None:
        return []
    if not isinstance(raw, list) or len(raw) > 8:
        raise ValueError('Introduce hasta ocho condiciones por ecuación.')
    conditions = []
    for condition in raw:
        if not isinstance(condition, dict):
            raise ValueError('Cada condición requiere un punto, un orden y un valor.')
        try:
            n = int(condition.get('order', 0))
        except (TypeError, ValueError) as error:
            raise ValueError('El orden de la condición debe ser un entero.') from error
        if n < 0 or n > order:
            raise ValueError('El orden de la condición no corresponde a la ecuación.')
        point, _ = parse_expression(str(condition.get('x', '')), {})
        value, _ = parse_expression(str(condition.get('value', '')), {})
        if not (point.is_number and point.is_real and value.is_number and value.is_real):
            raise ValueError('El punto y el valor de la condición deben ser números reales.')
        conditions.append((point, n, value))
    return conditions


def is_zero(expression):
    return expression == 0 or expression.is_zero is True


def simplify(expression):
    result = sp.simplify(sp.trigsimp(sp.cancel(expression)))
    if result.has(sp.sinh, sp.cosh, sp.tanh):
        rewritten = result.replace(
            lambda node: node.func in {sp.sinh, sp.cosh, sp.tanh},
            lambda node: node.rewrite(sp.exp),
        )
        alternate = sp.simplify(rewritten)
        if sp.count_ops(alternate) < sp.count_ops(result):
            return alternate
    return result


def identify_constant_parameters(expression):
    return sorted(
        (s for s in expression.free_symbols if re.fullmatch(r'C[1-6]?', str(s))),
        key=str,
    )


def package_solution(ode, result, kind, verified, restrictions=None):
    expression = result.rhs if isinstance(result, sp.Equality) and result.lhs in {ode.y, ode.function()} else None
    return {
        **pack(result), 'expression': str(expression) if expression is not None else None,
        'kind': kind, 'verified': verified, 'restrictions': restrictions or [],
    }


def relation_residual(ode, relation):
    fx = sp.diff(relation, ode.x)
    fy = sp.diff(relation, ode.y)
    if not relation.has(ode.y) or fy == 0:
        raise ValueError('La relación implícita debe depender de la función.')
    derivatives = [ode.y, sp.cancel(-fx / fy)]
    for _ in range(2, ode.order + 1):
        previous = derivatives[-1]
        derivatives.append(simplify(sp.diff(previous, ode.x) + sp.diff(previous, ode.y) * derivatives[1]))
    substitutions = dict(zip(ode.derivatives, derivatives))
    substituted = ode.raw.xreplace(substitutions)
    residual = simplify(substituted)
    if not is_zero(residual):
        numerator, denominator = sp.fraction(sp.cancel(residual))
        try:
            numerator = sp.rem(numerator, relation, ode.y)
            residual = simplify(numerator / denominator)
        except sp.PolynomialError:
            for parameter in identify_constant_parameters(relation):
                if sp.diff(relation, parameter).is_nonzero and not sp.diff(relation, parameter).has(parameter):
                    expression = sp.solve(relation, parameter)
                    if len(expression) == 1:
                        residual = simplify(residual.subs(parameter, expression[0]))
                        break
    return derivatives, substituted, residual, substitutions, [(fy, 'nonzero')]


def expression_residual(ode, expression):
    derivatives = [sp.diff(expression, ode.x, n) for n in range(ode.order + 1)]
    substitutions = dict(zip(ode.derivatives, derivatives))
    substituted = sp.Add(ode.left.xreplace(substitutions), -ode.right.xreplace(substitutions), evaluate=False)
    residual = simplify(substituted)
    restrictions = []
    if not is_zero(residual) and residual.has(sp.Abs, sp.sign, sp.DiracDelta, sp.Piecewise):
        positive = sp.Dummy('u', positive=True)
        if all(is_zero(simplify(residual.subs(ode.x, sign * positive))) for sign in [-1, 1]):
            residual = sp.S.Zero
            restrictions.append((ode.x, 'nonzero'))
    return derivatives, substituted, residual, substitutions, restrictions


def classify_solution(ode, solution):
    if solution.lhs in {ode.y, ode.function()}:
        residual = expression_residual(ode, solution.rhs)[2]
        return is_zero(residual)
    _, _, residual, _, _ = relation_residual(ode, solution.lhs - solution.rhs)
    return is_zero(residual)


def integrate_exact(ode, steps):
    x, y = ode.x, ode.y
    m, n = first_order_form(ode)
    constant = sp.Symbol('C1', real=True)
    if not is_zero(simplify(sp.diff(m, y) - sp.diff(n, x))):
        raise ValueError('La forma diferencial dada no es exacta.')
    terms = sp.integrate(m, x)
    correction = simplify(n - sp.diff(terms, y))
    if correction.has(x):
        raise ValueError('No se pudo separar la corrección de la función potencial.')
    potential = simplify(terms + sp.integrate(correction, y))
    steps.append(step('Comprobar exactitud', 'Calcular derivadas parciales', 'La condición de exactitud local es M_y = N_x.', equality(sp.diff(m, y), sp.diff(n, x)), verified=True))
    steps.append(step('Construir el potencial', 'Integrar M respecto de x y ajustar la función de y', 'Si F_x=M, entonces F=∫M dx+g(y). Exigir F_y=N determina g′(y).', equality(sp.Function('F')(x, y), potential), before=equality(sp.Function('g')(y).diff(y), correction), verified=True))
    steps.append(step('Relacionar las variables', 'Igualar el potencial a una constante', 'Sobre cada curva solución la derivada total del potencial vale cero.', equality(potential, constant), verified=True))
    return [equality(potential, constant)], []


def integrate_differential_factor(ode, steps):
    variable, denominator, logarithmic_derivative = differential_multiplier(ode)
    multiplier = sp.exp(sp.integrate(logarithmic_derivative, variable))
    m, n = first_order_form(ode)
    scaled_m, scaled_n = [simplify(multiplier * item) for item in (m, n)]
    derivative = ode.derivatives[1]
    scaled = scaled_m + scaled_n * derivative
    transformed = Ode(ode.x, ode.y, ode.derivatives, scaled, scaled, sp.S.Zero, ode.domains, 1, (scaled_m, scaled_n))
    steps.append(step('Encontrar un factor integrante', 'Integrar la derivada logarítmica del factor', 'El cociente de derivadas parciales depende de una sola variable. La función exponencial resultante convierte la forma en exacta.', equality(sp.Symbol('mu'), multiplier), before=equality(sp.Derivative(sp.Function('h')(variable), variable), logarithmic_derivative), restriction=sp.latex(denominator) + r'\ne 0 durante el cálculo del cociente.', verified=is_zero(simplify(sp.diff(multiplier, variable) - logarithmic_derivative * multiplier))))
    return integrate_exact(transformed, steps)


def integrate_separable(ode, parts, steps):
    x, y = ode.x, ode.y
    a, b = parts['coeff'] * parts[x], parts[y]
    if is_zero(b) or ode.explicit_rhs() == 0:
        return [equality(ode.y, sp.Symbol('C1', real=True))], []
    left = sp.integrate(1 / b, y)
    right = sp.integrate(a, x)
    constant = sp.Symbol('C1', real=True)
    equilibria = []
    if b.has(y):
        try:
            candidates = sp.solveset(b, y, domain=sp.S.Reals)
            if isinstance(candidates, sp.FiniteSet):
                equilibria = [equality(y, r) for r in candidates if classify_solution(ode, equality(y, r))]
        except (NotImplementedError, ValueError, TypeError):
            pass
    steps.append(step('Separar variables', 'Dividir por el factor de y', 'En una región donde ese factor sea distinto de cero, cada miembro depende de una sola variable.', sp.latex(1 / b) + r'\,d' + sp.latex(y) + '=' + sp.latex(a) + r'\,d' + sp.latex(x), before=equality(ode.derivatives[1], a * b), restriction='Se examinan por separado las raíces del factor de y.', verified=True))
    steps.append(step('Integrar ambos miembros', 'Calcular las primitivas', 'Las derivadas de las primitivas deben recuperar los integrandos en la rama elegida. Los logaritmos de una variable real se leen con valor absoluto cuando el argumento puede ser negativo.', equality(left, right + constant), before=equality(sp.Integral(1 / b, y), sp.Integral(a, x) + constant), verified=is_zero(simplify(sp.diff(left, y) - 1 / b)) and is_zero(simplify(sp.diff(right, x) - a))))
    try:
        result = dsolve(ode.symbolic(), ode.function(), hint='separable')
        results = result if isinstance(result, list) else [result]
        if any(not classify_solution(ode, item) for item in results):
            raise ValueError('La forma despejada no se pudo verificar.')
    except (NotImplementedError, ValueError, TypeError):
        results = [equality(left, right + constant)]
    if equilibria:
        steps.append(step('Revisar soluciones de equilibrio', 'Sustituir las raíces reales del factor dividido', 'Una división por un factor dependiente de y puede omitir soluciones constantes.', r',\quad'.join(sp.latex(eq) for eq in equilibria), verified=True))
    return results, equilibria


def integrate_linear(ode, coeffs, forced, steps):
    x, y = ode.x, ode.y
    a, b = [sp.cancel(value / coeffs[1]) for value in [coeffs[0], forced]]
    mu = sp.exp(sp.integrate(a, x))
    primitive = sp.integrate(sp.simplify(mu * b), x)
    c = sp.Symbol('C1', real=True)
    result = equality(y, simplify((primitive + c) / mu))
    steps.append(step('Normalizar la ecuación', 'Dividir por el coeficiente de y′', 'La forma normal es y′+p(x)y=q(x).', equality(ode.derivatives[1] + a * y, b), before=equality(ode.left, ode.right), restriction='El coeficiente de y′ debe ser distinto de cero.', verified=True))
    steps.append(step('Calcular el factor integrante', 'Integrar p(x) y exponenciar', 'Así μ′=pμ y se puede aplicar la regla del producto.', equality(sp.Symbol('mu'), mu), before=equality(sp.Symbol('mu'), sp.exp(sp.Integral(a, x))), verified=is_zero(simplify(sp.diff(mu, x) - a * mu))))
    steps.append(step('Integrar la derivada del producto', 'Multiplicar por μ e integrar', 'La regla del producto transforma la ecuación en (μy)′=μq.', equality(mu * y, primitive + c), before=equality(sp.Derivative(mu * ode.function(), x), mu * b), verified=is_zero(simplify(sp.diff(primitive, x) - mu * b))))
    return [result], []


def characteristic(ode, coeffs, steps, cauchy=False):
    r = sp.Symbol('r')
    x = ode.x
    if cauchy:
        p = sp.expand(sum(sp.cancel(c / x**i) * sp.prod(r-j for j in range(i)) for i, c in enumerate(coeffs)))
        reason = 'En un intervalo que no cruza cero, sustituir y=|x|^r convierte x^i y^(i) en un producto descendente.'
    else:
        p = sp.expand(sum(c * r**i for i, c in enumerate(coeffs)))
        reason = 'Cada derivada de e^(rx) aporta una potencia de r.'
    roots = sp.roots(p, r)
    steps.append(step('Obtener la ecuación auxiliar', 'Sustituir la forma de prueba', reason, equality(p, 0), before=equality(ode.left, ode.right), verified=True))
    if roots:
        text = r',\quad '.join(f'{sp.latex(root)}\\;(m={mult})' for root, mult in roots.items())
        steps.append(step('Encontrar raíces y multiplicidades', 'Factorizar el polinomio auxiliar', 'Una raíz de multiplicidad m aporta m soluciones. Las raíces complejas conjugadas se pueden combinar en senos y cosenos reales.', text, before=equality(sp.factor(p), 0), verified=all(is_zero(simplify(p.subs(r, root))) for root in roots)))


def apply_conditions(ode, results, conditions, steps):
    if not conditions:
        return results
    particular = []
    for solution in results:
        right = solution.rhs
        if solution.lhs not in {ode.y, ode.function()}:
            branches = sp.solve(solution.lhs - solution.rhs, ode.y)
        else:
            branches = [right]
        for expression in branches:
            equations = [simplify(sp.diff(expression, ode.x, order).subs(ode.x, point) - value) for point, order, value in conditions]
            if any(eq.has(sp.zoo, sp.nan, sp.oo, -sp.oo) for eq in equations):
                continue
            constants = identify_constant_parameters(expression)
            if not constants:
                derivative_values = {symbol: sp.diff(expression, ode.x, index) for index, symbol in enumerate(ode.derivatives[:ode.order + 1])}
                domains = ode.domains + expression_domains(*derivative_values.values())
                if all(is_zero(eq) for eq in equations) and all(domains_at_point(domains, derivative_values, ode.x, point) is True for point, _, _ in conditions):
                    particular.append(equality(ode.y, expression))
                continue
            for replacement in sp.solve(equations, constants, dict=True):
                candidate = simplify(expression.subs(replacement))
                derivative_values = {symbol: sp.diff(candidate, ode.x, index) for index, symbol in enumerate(ode.derivatives[:ode.order + 1])}
                raw_domains = ode.domains + expression_domains(*derivative_values.values())
                point_valid = all(domains_at_point(raw_domains, derivative_values, ode.x, point) is True for point, _, _ in conditions)
                if point_valid and all(is_zero(simplify(sp.diff(candidate, ode.x, order).subs(ode.x, point) - value)) for point, order, value in conditions):
                    particular.append(equality(ode.y, candidate))
                    steps.append(step('Aplicar las condiciones iniciales', 'Resolver las ecuaciones para las constantes', 'Se sustituye el punto inicial en la función o en la derivada indicada y se verifica el valor.', r',\quad'.join(sp.latex(equality(k, v)) for k, v in replacement.items()) or r'\text{Constantes libres}', before=r',\quad'.join(sp.latex(equality(eq, 0)) for eq in equations), verified=True))
    if not particular:
        raise ValueError('Las condiciones son incompatibles, indefinidas o no pudieron resolverse simbólicamente en la clase calculada.')
    return list(dict.fromkeys(particular))


def laplace_ivp(ode, coeffs, forcing, conditions, steps):
    t, s = sp.symbols('t s', positive=True)
    y_s = sp.Symbol('Y')
    values = {order: value for point, order, value in conditions if is_zero(point)}
    if len(conditions) != ode.order or set(values) != set(range(ode.order)):
        raise ValueError('Laplace requiere exactamente una condición en cero para cada orden desde 0 hasta n−1.')
    transformed_rhs, convergence, condition = sp.laplace_transform(forcing.subs(ode.x, t), t, s)
    if transformed_rhs.has(sp.LaplaceTransform):
        raise ValueError('El motor no encontró la transformada de Laplace para el término independiente.')
    correction = sum(coeffs[i] * sum(s**(i-1-j) * values[j] for j in range(i)) for i in range(1, ode.order + 1))
    polynomial = sum(c * s**i for i, c in enumerate(coeffs))
    transformed = sp.cancel((transformed_rhs + correction) / polynomial)
    solution = sp.inverse_laplace_transform(transformed, s, t)
    if solution.has(sp.InverseLaplaceTransform):
        raise ValueError('El motor no encontró la inversa simbólica para esta expresión.')
    solution = simplify(solution.replace(lambda v: v.func == sp.Heaviside and v.args[0] == t, lambda v: sp.S.One).subs(t, ode.x))
    steps.append(step('Transformar el problema inicial', 'Aplicar la regla de Laplace para cada derivada', 'Los términos iniciales se restan de s^n Y(s) al transformar una derivada de orden n.', equality(polynomial * y_s - correction, transformed_rhs), before=equality(ode.left, ode.right), verified=True))
    steps.append(step('Despejar la transformada', 'Resolver la ecuación algebraica para Y(s)', 'Se conserva el semiplano de convergencia y se evitan los polos del cociente.', equality(y_s, transformed), before=equality(polynomial * y_s - correction, transformed_rhs), verified=True))
    steps.append(step('Invertir la transformada', 'Regresar a la variable independiente', 'La convención unilateral construye la solución para tiempos no negativos. El valor en cero se toma por continuidad cuando existe.', equality(ode.y, solution), restriction='x ≥ 0, o la variable independiente seleccionada ≥ 0.'))
    return [equality(ode.y, solution)], []


def finite_number(value):
    try:
        numeric = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return numeric if math.isfinite(numeric) else None


def numeric_call(expression, replacements):
    return finite_number(expression.subs(replacements, simultaneous=True).evalf())


def numeric_ode(ode, payload, method, conditions, classification, steps):
    if len(conditions) != 1 or conditions[0][1] != 0:
        raise ValueError('Introduce una condición inicial de orden 0 para la integración numérica.')
    x0, _, y0 = conditions[0]
    max_x = finite_number(payload.get('max', float(x0) + 5))
    if max_x is None or abs(max_x - float(x0)) > 100 or max_x == float(x0):
        raise ValueError('Introduce un extremo finito a una distancia positiva de hasta 100 unidades del inicio.')
    try:
        count = int(payload.get('steps', 100))
    except (TypeError, ValueError) as error:
        raise ValueError('Usa un número entero de pasos.') from error
    if not 5 <= count <= 320:
        raise ValueError('Utiliza entre 5 y 320 pasos.')
    h = (max_x - float(x0)) / count
    rhs = ode.explicit_rhs()
    if rhs is None:
        raise ValueError('El integrador requiere una primera derivada despejable.')

    def field(x, y):
        values = {ode.x: x, ode.y: y}
        if domains_at_point(ode.domains, {ode.y: sp.Float(y)}, ode.x, sp.Float(x)) is False:
            raise ValueError('Una evaluación salió del dominio de la ecuación.')
        numeric = numeric_call(rhs, values)
        if numeric is None:
            raise ValueError('La solución salió del dominio o excedió el rango numérico.')
        return numeric

    points = [[float(x0), float(y0)]]
    for _ in range(count):
        x, y = points[-1]
        first = field(x, y)
        if method == 'euler':
            y_next = y + h * first
        else:
            second = field(x + h / 2, y + h * first / 2)
            third = field(x + h / 2, y + h * second / 2)
            fourth = field(x + h, y + h * third)
            y_next = y + h * (first + 2 * second + 2 * third + fourth) / 6
        if not math.isfinite(y_next):
            break
        points.append([x + h, y_next])
    formula = r'y_{n+1}=y_n+h f(x_n,y_n)' if method == 'euler' else r'y_{n+1}=y_n+\frac h6(k_1+2k_2+2k_3+k_4)'
    steps.append(step('Integrar desde el punto inicial', 'Evaluar la pendiente en cada paso', 'El tamaño de paso afecta el error global. Puedes reducirlo para comparar aproximaciones.', formula))
    return {'classification': classification, 'solutions': [], 'steps': steps, 'method': method, 'restrictions': classification['restrictions'], 'warnings': ['Aproximación numérica sin demostración simbólica.'], 'points': points}


def solve_ode(payload):
    ode = ode_from(payload)
    conditions = read_conditions(payload.get('conditions'), ode.x, ode.order)
    details, coefficients, forcing, parts, hints = method_info(ode, conditions)
    available = [m['id'] for m in details['methods']]
    method = payload.get('method') or 'auto'
    if method == 'auto':
        priority = ['exact', 'separable', 'integrating_factor'] if ode.differentials else ['separable', 'linear', 'exact']
        priority += ['constant', 'undetermined', 'euler_cauchy', 'homogeneous_first', 'bernoulli', 'variation']
        method = next((m for m in priority if m in available), '')
    if method not in available:
        raise ValueError('El método elegido no está implementado para esta ecuación. Revisa la clasificación o prueba Euler/RK4 con una condición inicial.')
    steps = [
        step('Clasificar la ecuación', 'Examinar derivadas y coeficientes', details['explanation'], equality(ode.left, ode.right), verified=True),
        step('Elegir el método', METHODS[method], 'La estructura identificada permite aplicar este procedimiento dentro de sus hipótesis.', equality(ode.left, ode.right), verified=True),
    ]
    if method in {'euler', 'rk4'}:
        return numeric_ode(ode, payload, method, conditions, details, steps)
    warnings = []
    equilibrium = []
    if method == 'exact':
        solutions, equilibrium = integrate_exact(ode, steps)
    elif method == 'integrating_factor':
        solutions, equilibrium = integrate_differential_factor(ode, steps)
    elif method == 'separable':
        solutions, equilibrium = integrate_separable(ode, parts, steps)
    elif method == 'linear':
        solutions, equilibrium = integrate_linear(ode, coefficients, forcing, steps)
    elif method == 'laplace':
        solutions, equilibrium = laplace_ivp(ode, coefficients, forcing, conditions, steps)
    else:
        known = {
            'constant': 'nth_linear_constant_coeff_homogeneous',
            'homogeneous_first': '1st_homogeneous_coeff_subs_dep_div_indep',
            'bernoulli': 'Bernoulli',
            'variation': 'nth_linear_constant_coeff_variation_of_parameters',
            'undetermined': 'nth_linear_constant_coeff_undetermined_coefficients',
            'annihilator': 'nth_linear_constant_coeff_undetermined_coefficients',
        }
        hint = known.get(method)
        if method == 'euler_cauchy':
            hint = next(h for h in hints if h.startswith('nth_linear_euler_eq_') and not h.endswith('_Integral'))
        if method == 'reduction':
            solutions = [solve_reduction(ode, payload, coefficients, steps)]
        else:
            if method in {'constant', 'undetermined', 'annihilator', 'euler_cauchy'}:
                characteristic(ode, coefficients, steps, cauchy=method == 'euler_cauchy')
            if method in {'undetermined', 'annihilator'}:
                undetermined_steps(ode, coefficients, forcing, steps, method)
            if method == 'homogeneous_first':
                v = sp.Symbol('v', real=True)
                reduced = simplify((ode.explicit_rhs().subs(ode.y, v * ode.x) - v) / ode.x)
                steps.append(step('Cambiar la variable dependiente', 'Sustituir y=xv y aplicar la regla del producto', 'La sustitución convierte una ecuación homogénea de primer orden en una separable en v.', equality(sp.Symbol("v'"), reduced), restriction='Trabaja en un intervalo que no cruce x=0.', verified=True))
            if method == 'bernoulli':
                bernoulli_equilibria = bernoulli_steps(ode, steps)
                equilibrium.extend(bernoulli_equilibria)
            if method == 'variation':
                characteristic(ode, coefficients, steps)
                variation_steps(ode, coefficients, forcing, steps)
            try:
                result = dsolve(ode.symbolic(), ode.function(), hint=hint)
            except (NotImplementedError, ValueError, TypeError) as error:
                raise ValueError('SymPy no encontró una forma simbólica con este método.') from error
            solutions = result if isinstance(result, list) else [result]
    if conditions and method != 'laplace':
        solutions = apply_conditions(ode, solutions + equilibrium, conditions, steps)
        equilibrium = []
    restrictions = details['restrictions'][:]
    if method in {'euler_cauchy', 'homogeneous_first'}:
        if sp.latex(ode.x) + r'\ne 0' not in restrictions:
            restrictions.append(sp.latex(ode.x) + r'\ne 0')
        if method == 'euler_cauchy':
            solutions = [equality(eq.lhs, eq.rhs.xreplace({sp.log(ode.x): sp.log(sp.Abs(ode.x))})) for eq in solutions]
    if method == 'laplace':
        restrictions.append(sp.latex(ode.x) + r'\ge 0')
    packed = []
    for result in solutions + equilibrium:
        if not isinstance(result, sp.Equality):
            continue
        try:
            explicit = result.lhs in {ode.y, ode.function()}
            data = expression_residual(ode, result.rhs) if explicit else relation_residual(ode, result.lhs - result.rhs)
            derivatives, substituted, residual, substitutions, local_domains = data
            verified = is_zero(residual)
            result_domains = [(d.xreplace(substitutions), kind) for d, kind in ode.domains] + local_domains + expression_domains(*derivatives)
            kind = 'equilibrium' if result in equilibrium else 'particular' if conditions else 'family'
            packed.append(package_solution(ode, result, kind, verified, describe_domains(result_domains)))
            steps.append(step('Calcular las derivadas', 'Derivar hasta el orden de la ecuación', 'En una relación implícita se utiliza la derivada total y se conserva la condición de rama regular.', r',\quad'.join(sp.latex(equality(symbol, d)) for symbol, d in zip(ode.derivatives[1:], derivatives[1:])), before=result, verified=True))
            steps.append(step('Comprobar por sustitución', 'Derivar y sustituir en la ecuación original', 'Se evalúa el residuo de los dos miembros, en la rama y el dominio donde están definidos.', equality(residual, 0), before=substituted, verified=verified))
        except (ValueError, NotImplementedError, TypeError, sp.PolynomialError):
            packed.append(package_solution(ode, result, 'candidate', False))
    if not packed:
        raise ValueError('No se obtuvo una forma de solución que la interfaz pueda presentar.')
    if any(not candidate['verified'] for candidate in packed):
        warnings.append('El motor dejó al menos un resultado como candidato sin validación simbólica concluyente.')
    if method == 'laplace':
        for point, n, target in conditions:
            if any(not is_zero(simplify(sp.diff(solution.rhs, ode.x, n).subs(ode.x, point) - target)) for solution in solutions):
                raise ValueError('La transformada inversa no verificó todas las condiciones iniciales.')
    return {'classification': details, 'solutions': packed, 'steps': steps, 'restrictions': restrictions, 'method': method, 'warnings': warnings}


def solve_reduction(ode, payload, coefficients, steps):
    x, y = ode.x, ode.y
    known, _ = parse_expression(payload.get('known_solution', ''), {str(x): x})
    if is_zero(known) or not is_zero(expression_residual(ode, known)[2]):
        raise ValueError('Introduce una solución conocida no nula que satisfaga la ecuación, en «Solución conocida».')
    a = sp.cancel(coefficients[1] / coefficients[2])
    v = sp.Function('v')(x)
    u = sp.Function('u')(x)
    reduced = equality(sp.diff(u, x) + simplify(2*sp.diff(known, x)/known + a) * u, 0)
    integrand = sp.exp(-sp.integrate(a, x)) / known**2
    second = simplify(known * sp.integrate(integrand, x))
    steps.append(step('Reducir el orden', 'Sustituir y=y₁v y nombrar u=v′', 'Los términos que multiplican a v se cancelan porque y₁ satisface la ecuación original.', reduced, before=equality(y, known * v), restriction='Trabaja en una rama donde y₁ ≠ 0.', verified=True))
    steps.append(step('Encontrar otra solución', 'Integrar la ecuación lineal para u y multiplicar por y₁', 'El Wronskiano de ambas soluciones es y₁²v′ y es no nulo en un intervalo regular.', equality(sp.Symbol('y2'), second), before=sp.Integral(integrand, x), verified=is_zero(expression_residual(ode, second)[2])))
    return equality(y, known * sp.Symbol('C1') + second * sp.Symbol('C2'))


def bernoulli_steps(ode, steps):
    x, y = ode.x, ode.y
    a = sp.S.Zero
    b = sp.S.Zero
    exponent = None
    for term in sp.Add.make_args(sp.expand(ode.explicit_rhs())):
        power = term.as_powers_dict()[y]
        coefficient = simplify(term / y**power)
        if coefficient.has(y):
            return []
        if power == 1:
            a += coefficient
        elif exponent is None or power == exponent:
            exponent = power
            b += coefficient
        else:
            return []
    if exponent is None or exponent in {0, 1}:
        return []
    z = sp.Function('z')(x)
    reduced = equality(sp.diff(z, x) - (1-exponent)*a*z, (1-exponent)*b)
    function = ode.function()
    steps.append(step('Linealizar la ecuación de Bernoulli', 'Sustituir z=y^(1−n) y derivar', 'Multiplicar la ecuación por (1−n)y^(−n) permite reconocer z′. Se resuelve la ecuación lineal resultante por factor integrante.', reduced, before=equality(z, function**(1-exponent)), restriction='Trabaja en una rama real donde y no se anule y las potencias estén definidas.', verified=True))
    if is_zero(ode.explicit_rhs().subs(y, 0)):
        return [equality(y, 0)]
    return []


def variation_steps(ode, coefficients, forcing, steps):
    x = ode.x
    homogeneous_part = ode.symbolic() + forcing
    complementary = dsolve(homogeneous_part, ode.function(), hint='nth_linear_constant_coeff_homogeneous')
    constants = identify_constant_parameters(complementary.rhs)
    basis = [sp.diff(complementary.rhs, symbol) for symbol in constants]
    if len(basis) != ode.order:
        return
    matrix = sp.Matrix([[sp.diff(function, x, order) for function in basis] for order in range(ode.order)])
    column = sp.zeros(ode.order, 1)
    column[-1] = sp.cancel(forcing / coefficients[-1])
    derivatives = simplify_matrix(matrix.inv() * column)
    named = sp.Matrix([sp.Symbol(f"u_{i + 1}'") for i in range(ode.order)])
    steps.append(step('Determinar cómo varían los parámetros', 'Resolver el sistema wronskiano para las derivadas de los parámetros', 'Las primeras condiciones cancelan las derivadas inferiores de los parámetros. La última fila reproduce el forzamiento normalizado.', equality(named, derivatives), before=equality(matrix * named, column), restriction='El Wronskiano no debe anularse en el intervalo.', verified=all(is_zero(node) for node in simplify_matrix(matrix * derivatives - column))))


def undetermined_steps(ode, coefficients, forcing, steps, method):
    if method == 'annihilator':
        x = ode.x
        for n in range(1, 7):
            constants = sp.symbols(f'a:{n}')
            derivatives = [sp.expand(sp.diff(forcing, x, i)) for i in range(n)]
            proposed = sp.expand(sp.diff(forcing, x, n) + sum(a * d for a, d in zip(constants, derivatives)))
            residual_terms = [term.as_independent(x, as_Add=False) for term in sp.Add.make_args(proposed)]
            by_factor = {}
            for coef, factor in residual_terms:
                by_factor[factor] = by_factor.get(factor, 0) + coef
            substitutions = sp.solve(list(by_factor.values()), constants, dict=True)
            if substitutions:
                d = sp.Symbol('D')
                polynomial = (d**n + sum(a*d**i for i, a in enumerate(constants))).subs(substitutions[0])
                if is_zero(simplify(proposed.subs(substitutions[0]))):
                    steps.append(step('Anular el forzamiento', 'Encontrar un operador diferencial con coeficientes constantes', 'Aplicar este operador al miembro derecho da cero. Los términos adicionales de la nueva ecuación ayudan a elegir la particular y luego se comprueban en la ecuación original.', equality(sp.Function('A')(d), sp.factor(polynomial)), before=forcing, verified=True))
                    break
    steps.append(step('Separar la parte particular', 'Proponer una combinación del tipo de forzamiento y sustituirla', 'Si una raíz del forzamiento coincide con una raíz característica de multiplicidad m, se multiplica la propuesta por x^m. Los coeficientes se obtienen igualando los términos tras aplicar el operador.', equality(sp.Function('L')(sp.Symbol('y_p')), forcing), before=equality(ode.left, ode.right), verified=True))


def solution_symbols(ode):
    return {str(ode.x): ode.x, str(ode.y): ode.y}


def domains_at_point(domains, substitutions, x, point):
    unknown = False
    for expression, condition in domains:
        value = simplify(expression.xreplace(substitutions).subs(x, point))
        if value.has(sp.zoo, sp.nan, sp.oo, -sp.oo):
            return False
        checks = {'nonzero': value.is_nonzero, 'positive': value.is_positive, 'nonnegative': value.is_nonnegative}
        if checks[condition] is False:
            return False
        if checks[condition] is None:
            unknown = True
    return None if unknown else True


def condition_results(ode, solution, implicit, derivatives, source_domains, conditions):
    output = []
    for point, order, value in conditions:
        restrictions = source_domains
        if implicit:
            known_y = next((v for xi, n, v in conditions if xi == point and n == 0), None)
            if known_y is None:
                reason = 'Hace falta el valor de la función en ese punto para elegir una rama.'
                actual, status = None, 'indeterminate'
            else:
                curve = simplify(solution.subs({ode.x: point, ode.y: known_y}))
                actual = simplify(derivatives[order].subs({ode.x: point, ode.y: known_y}))
                domain_ok = domains_at_point(restrictions, {ode.y: known_y}, ode.x, point)
                status = 'correct' if is_zero(curve) and is_zero(simplify(actual - value)) and domain_ok is True else 'incorrect'
                if domain_ok is None or (not is_zero(curve) and curve.is_zero is None):
                    status = 'indeterminate'
                reason = 'Se comprueba la pertenencia del punto a la curva y la pendiente de la rama.'
        else:
            actual = simplify(derivatives[order].subs(ode.x, point))
            domain_ok = domains_at_point(restrictions, {}, ode.x, point)
            difference = simplify(actual - value)
            if domain_ok is False or actual.has(sp.zoo, sp.nan, sp.oo, -sp.oo):
                status = 'incorrect'
                reason = 'El punto no está en el dominio de la ecuación o la solución.'
            else:
                status = 'correct' if is_zero(difference) and domain_ok is True else 'incorrect' if difference.is_zero is False else 'indeterminate'
                reason = 'Se evalúa la derivada solicitada en el punto dado.'
        output.append({'point': pack(point), 'order': order, 'expected': pack(value), 'actual': pack(actual) if actual is not None else None, 'status': status, 'message': reason})
    return output


def domain_interval(payload):
    value = payload.get('domain')
    if not value:
        return None
    if isinstance(value, str):
        value = re.sub(r'^[\[(]|\s?[\])]$', '', value.strip()).split(',')
    if isinstance(value, dict):
        value = [value.get('min'), value.get('max')]
    if not isinstance(value, (tuple, list)) or len(value) != 2:
        raise ValueError('Introduce el intervalo como a,b, con dos extremos reales finitos.')
    a, b = [finite_number(node) for node in value]
    if a is None or b is None or a >= b or b - a > 10 ** 6:
        raise ValueError('El extremo inicial del dominio debe ser menor que el final.')
    return sp.Interval.open(sp.Rational(str(a)), sp.Rational(str(b)))


def holds_on_interval(domains, expression, x, interval):
    supported = admissible_domain(domains, expression, x, interval)
    if supported is None:
        return None
    return (interval - supported).is_empty


def admissible_domain(domains, expression, x, region):
    try:
        supported = continuous_domain(expression, x, region)
        for operand, rule in domains:
            if operand.free_symbols - {x}:
                return None
            if rule == 'nonzero':
                roots = sp.solveset(operand, x, domain=region)
                supported -= roots
            else:
                relation = operand > 0 if rule == 'positive' else operand >= 0
                if relation == sp.S.true:
                    continue
                if relation == sp.S.false:
                    return sp.S.EmptySet
                allowed = sp.solve_univariate_inequality(relation, x, relational=False)
                supported = supported.intersect(allowed)
        return supported
    except (NotImplementedError, ValueError, TypeError):
        return None


def check_implicit_branch(expression, domains, x, y, constants):
    if expression.is_positive or expression.is_negative:
        return False
    try:
        branches = sp.solve(expression, y)
    except (ValueError, NotImplementedError):
        return None
    if not branches:
        return None
    real_branches = [root for root in branches if root.is_real is not False]
    if not real_branches:
        return False
    usable_roots = []
    for root in real_branches:
        constraints = [(simplify(operand.subs(y, root)), kind) for operand, kind in domains]
        if any(domains_at_point([(operand, kind)], {}, x, 0) is False for operand, kind in constraints if not operand.free_symbols):
            continue
        usable_roots.append(root)
        for value in (0, 1, -1, 2, -2):
            assigned = {constant: value for constant in constants}
            assigned_constraints = [(operand.subs(assigned), kind) for operand, kind in constraints]
            specific_root = root.subs(assigned)
            for coordinate in (1, -1, 0, 2, -2, sp.Rational(1, 2)):
                coordinate_value = simplify(specific_root.subs(x, coordinate))
                if coordinate_value.is_real and coordinate_value.is_finite and domains_at_point(assigned_constraints, {}, x, coordinate) is True:
                    return True
    return None if usable_roots else False


def verify_ode(payload):
    ode = ode_from(payload)
    conditions = read_conditions(payload.get('conditions'), ode.x, ode.order)
    interval = domain_interval(payload)
    proposed = normalize(payload.get('solution'))
    x, y = ode.x, ode.y
    proposed = re.sub(rf"{y}\(\s*{x}\s*\)", str(y), proposed)
    sides = proposed.split('=')
    if len(sides) > 2:
        raise ValueError('Escribe una expresión explícita o una sola igualdad implícita.')
    symbols = solution_symbols(ode)
    parsers = [Parser(side, symbols) for side in sides]
    values = [parser.parse() for parser in parsers]
    solution_domains = [constraint for parser in parsers for constraint in parser.domains]
    implicit = False
    if len(values) == 1:
        expression = values[0]
        if expression.has(y):
            raise ValueError('Una solución explícita no puede depender de sí misma. Usa una igualdad para una relación implícita.')
    elif values[0] == y and not values[1].has(y):
        expression = values[1]
    elif values[1] == y and not values[0].has(y):
        expression = values[0]
    else:
        implicit = True
        expression = simplify(values[0] - values[1])
    if expression.is_real is False:
        raise ValueError('Esta verificación estudia soluciones reales.')
    data = relation_residual(ode, expression) if implicit else expression_residual(ode, expression)
    derivatives, substituted, residual, substitutions, local_domains = data
    raw_domains = [(expr.xreplace(substitutions), kind) for expr, kind in ode.domains]
    raw_domains += [(expr.xreplace(substitutions), kind) for expr, kind in solution_domains]
    raw_domains += local_domains + expression_domains(*derivatives)
    conditions_data = condition_results(ode, expression, implicit, derivatives, raw_domains, conditions)
    restrictions = describe_domains(raw_domains)
    constants = identify_constant_parameters(expression)
    confidence = True
    if not implicit:
        if interval is not None:
            confidence = holds_on_interval(raw_domains, expression, x, interval)
        elif raw_domains:
            natural_domain = admissible_domain(raw_domains, expression, x, sp.S.Reals)
            if natural_domain is not None and natural_domain.is_empty is True:
                confidence = False
    elif interval is not None:
        confidence = None
    numeric_counterexample = None
    numerical_samples = []
    if not implicit and not constants and not is_zero(residual):
        sample_points = [-3, -2, -1, -0.25, 0, 0.25, 1, 2, 3]
        if interval is not None:
            sample_points = [interval.start + (interval.end - interval.start) * sp.Rational(i, 10) for i in range(1, 10)]
        for point in sample_points:
            point = sp.Rational(point)
            if domains_at_point(raw_domains, {}, x, point) is True:
                evaluated = simplify(residual.subs(x, point))
                magnitude = finite_number(evaluated)
                if magnitude is not None:
                    numerical_samples.append(abs(magnitude))
                if evaluated.is_real and evaluated.is_zero is False:
                    numeric_counterexample = {'point': pack(point), 'residual': pack(evaluated)}
                    if payload.get('tolerance') is None:
                        break
    branch_exists = check_implicit_branch(expression, raw_domains, x, y, constants) if implicit and is_zero(residual) else True
    if branch_exists is None:
        confidence = None
    invalid = any(domains_at_point([(operand, kind)], {}, x, 0) is False for operand, kind in raw_domains if not operand.free_symbols)
    invalid |= bool(not implicit and expression.has(sp.zoo, sp.nan, sp.oo, -sp.oo))
    full_family = False
    if is_zero(residual) and not implicit and len(constants) == ode.order and not conditions:
        coeffs, _ = coefficient_list(ode)
        if coeffs is not None:
            modes = [sp.diff(expression, parameter) for parameter in constants]
            if not any(mode.has(*constants) for mode in modes):
                jacobian = sp.wronskian(modes, x)
                full_family = any(simplify(jacobian.subs(x, pt)).is_nonzero for pt in (0, 1, -1, 2, -2))
        elif ode.order == 1:
            derivative_c = simplify(sp.diff(expression, constants[0]))
            full_family = not is_zero(derivative_c)
    if invalid or branch_exists is False or confidence is False:
        status, message = 'invalid', 'La expresión carece de una rama real verificable o contiene un punto excluido en el dominio solicitado.'
    elif is_zero(residual) and confidence is None:
        status, message = 'indeterminate', 'El residuo simbólico es cero, pero no se pudo demostrar validez en todo el intervalo pedido.'
    elif is_zero(residual) and any(c['status'] == 'incorrect' for c in conditions_data):
        status, message = 'partial', 'La ecuación se satisface, pero al menos una condición adicional falla.'
    elif is_zero(residual) and any(c['status'] == 'indeterminate' for c in conditions_data):
        status, message = 'indeterminate', 'La ecuación se satisface en el dominio natural. No se pudieron establecer todas las condiciones adicionales.'
    elif is_zero(residual) and payload.get('general') and not full_family:
        status, message = 'partial', 'El residuo es cero, pero la verificación no establece que la propuesta represente toda la familia general.'
    elif is_zero(residual):
        status = 'particular' if not constants else 'correct'
        message = 'La solución particular satisface simbólicamente la ecuación en su dominio.' if status == 'particular' else 'El residuo simbólico es cero bajo las restricciones indicadas.'
    elif numeric_counterexample and numeric_tolerance(payload, numerical_samples) and all(c['status'] == 'correct' for c in conditions_data):
        status, message = 'compatible', 'El residuo en los puntos muestreados queda dentro de la tolerancia indicada. No se obtuvo una identidad simbólica.'
    elif numeric_counterexample or (not implicit and residual.is_number and residual.is_nonzero):
        status, message = 'incorrect', 'Se obtuvo un residuo distinto de cero en un punto válido del dominio.'
    else:
        status, message = 'indeterminate', 'El motor no pudo comprobar una identidad ni obtener un contraejemplo válido.'
    return {
        'status': status, 'message': message, 'derivatives': [{'order': n, **pack(d)} for n, d in enumerate(derivatives[1:], 1)],
        'substitution': pack(substituted), 'residual': pack(residual), 'conditions': conditions_data,
        'restrictions': restrictions, 'source': 'implícita' if implicit else 'explícita',
        'counterexample': numeric_counterexample, 'general_established': full_family,
    }


def numeric_tolerance(payload, magnitudes):
    tolerance = finite_number(payload.get('tolerance'))
    return tolerance is not None and 0 < tolerance <= 0.1 and len(magnitudes) >= 5 and max(magnitudes) <= tolerance


def equivalent(payload):
    x = variable(payload.get('variable'), 'x')
    symbols = {str(x): x, 'n': sp.Symbol('n', integer=True), 'k': sp.Symbol('k', real=True)}
    parameters = payload.get('parameters') or []
    if not isinstance(parameters, list) or len(parameters) > 3:
        raise ValueError('Puedes indicar hasta tres parámetros adicionales de una letra.')
    for name in parameters:
        symbol = variable(name, '')
        symbols.setdefault(str(symbol), symbol)
    original = [payload.get('before'), payload.get('after')]
    if not all(isinstance(item, str) for item in original):
        raise ValueError('Escribe la expresión anterior y la nueva.')
    operation = payload.get('operation', 'equivalence')
    if operation not in {'equivalence', 'derivative', 'integral'}:
        raise ValueError('Selecciona equivalencia, derivación o integración.')
    restrictions = []
    per_input_restrictions = []
    expressions = []
    for item in original:
        components = item.split('=')
        if len(components) > 2:
            raise ValueError('Introduce una sola igualdad por paso.')
        parsed = [parse_expression(comp, symbols) for comp in components]
        item_restrictions = [rule for exp, rules in parsed for rule in rules]
        per_input_restrictions.append(describe_domains(item_restrictions))
        restrictions.extend(item_restrictions)
        expressions.append(parsed[0][0] - parsed[1][0] if len(parsed) == 2 else parsed[0][0])
    before, after = expressions
    if operation == 'derivative':
        before = sp.diff(before, x)
    elif operation == 'integral':
        after = sp.diff(after, x)
    residual = simplify(before - after)
    valid = is_zero(residual)
    if not valid and operation == 'equivalence' and all('=' in item for item in original) and not is_zero(after):
        ratio = simplify(before / after)
        valid = not ratio.free_symbols and ratio.is_nonzero is True
    guidance = {
        'equivalence': 'Compara ambas expresiones tras expandir o factorizar. Evita dividir por un factor que pueda anularse.',
        'derivative': 'Revisa las reglas del producto, la cadena y el signo de cada término.',
        'integral': 'Deriva tu propuesta para comprobar que recupera el integrando.',
    }
    return {
        'equivalent': valid, 'status': 'correct' if valid else 'unverified',
        'message': 'Transformación verificada en el dominio común.' if valid else guidance[operation],
        'residual': pack(residual), 'restrictions': describe_domains(restrictions),
        'inputRestrictions': per_input_restrictions[0], 'expectedRestrictions': per_input_restrictions[1],
    }


def laplace_transform(payload, inverse=False):
    t, s = sp.symbols('t s', real=True)
    source_variable, target = (s, t) if inverse else (t, s)
    source, domains = parse_expression(payload.get('expression'), {str(source_variable): source_variable})
    convergence = ''
    if inverse:
        result = simplify(sp.inverse_laplace_transform(source, s, t))
        if result.has(sp.InverseLaplaceTransform):
            raise ValueError('No se encontró una transformada inversa simbólica.')
        convergence = 'Transformada unilateral. Se presenta con su extensión causal cuando aparece H(t).'
        operation = 'Reconocer la inversa unilateral'
        representative = result.replace(lambda node: node.func == sp.Heaviside and node.args[0] == t, lambda node: sp.S.One)
        identity = equality(sp.Function('f')(t), representative)
    else:
        result, boundary, condition = sp.laplace_transform(source, t, s)
        if result.has(sp.LaplaceTransform):
            raise ValueError('No se encontró una transformada simbólica admisible.')
        convergence = pack(sp.re(s) > boundary)
        convergence['condition'] = pack(condition)
        operation = 'Evaluar la integral de Laplace'
        identity = equality(sp.Integral(sp.exp(-s*t)*source, (t, 0, sp.oo)), result)
    return {'input': pack(source), 'result': pack(result), 'convergence': convergence, 'restrictions': describe_domains(domains), 'steps': [step(operation, 'Aplicar la convención unilateral', 'El dominio de convergencia forma parte del resultado directo.', identity)]}


def wronskian(payload):
    variable_name = variable(payload.get('variable'), 'x')
    raw = payload.get('functions')
    if not isinstance(raw, list) or not 2 <= len(raw) <= 5:
        raise ValueError('Introduce entre 2 y 5 funciones.')
    functions = [parse_expression(item, {str(variable_name): variable_name})[0] for item in raw]
    matrix = sp.Matrix([[sp.diff(function, variable_name, i) for function in functions] for i in range(len(raw))])
    result = simplify(matrix.det())
    message = ('Un Wronskiano distinto de cero en algún punto establece independencia lineal en el intervalo.' if not is_zero(result) else 'El Wronskiano se anula idénticamente. Para concluir dependencia por este criterio se requieren hipótesis adicionales, como que todas sean soluciones de la misma EDO lineal homogénea regular del orden adecuado.')
    return {'matrix': pack(matrix), 'result': pack(result), 'message': message}


def read_system(payload):
    t = variable(payload.get('independent'), 't')
    names = payload.get('variables') or ['x', 'y']
    raw = payload.get('equations')
    if not isinstance(names, list) or not isinstance(raw, list) or not 2 <= len(names) <= 4 or len(raw) != len(names):
        raise ValueError('Introduce de 2 a 4 ecuaciones y el mismo número de variables.')
    variables = [variable(name, '') for name in names]
    if t in variables or len(set(variables)) != len(variables):
        raise ValueError('La variable independiente y las funciones deben tener nombres distintos.')
    derivatives = [sp.Symbol(f"{v}'", real=True) for v in variables]
    symbols = {str(v): v for v in (t, *variables, *derivatives)}
    expressions = []
    domains = []
    for equation in raw:
        sides = normalize(equation).split('=')
        if len(sides) != 2:
            raise ValueError('Escribe una igualdad por ecuación del sistema.')
        parsers = [Parser(part, symbols) for part in sides]
        left, right = [parser.parse() for parser in parsers]
        expressions.append(left - right)
        domains.extend(constraint for parser in parsers for constraint in parser.domains)
    vector = sp.Matrix(expressions)
    jacobian = vector.jacobian(derivatives)
    if jacobian == sp.zeros(len(names)) or jacobian.has(*symbols.values()) or jacobian.det() == 0:
        raise ValueError('Usa un sistema explícito o una matriz constante de coeficientes de derivadas que sea invertible.')
    rhs = simplify_matrix(-jacobian.inv() * vector.subs(dict.fromkeys(derivatives, 0)))
    if rhs.has(*derivatives):
        raise ValueError('El sistema solo admite ecuaciones lineales de primer orden.')
    matrix = simplify_matrix(rhs.jacobian(variables))
    if matrix.has(*symbols.values()):
        raise ValueError('El motor del sistema requiere una matriz de coeficientes constante.')
    forcing = simplify_matrix(rhs - matrix * sp.Matrix(variables))
    return t, variables, matrix, forcing, vector, derivatives, domains


def simplify_matrix(matrix):
    return matrix.applyfunc(simplify)


def read_system_initial(payload, size):
    raw = payload.get('initial') or []
    if not isinstance(raw, list) or len(raw) not in {0, size}:
        raise ValueError('Da un valor inicial por función, o deja los valores iniciales vacíos.')
    initial = [parse_expression(str(value), {})[0] for value in raw]
    if any(value.is_number is not True or value.is_real is not True for value in initial):
        raise ValueError('Los valores iniciales deben ser números reales.')
    return initial


def system(payload, verify=False):
    t, variables, matrix, forcing, original, derivatives, raw_domains = read_system(payload)
    size = len(variables)
    initial = read_system_initial(payload, size)
    steps = [step('Representar el sistema en forma matricial', 'Agrupar los coeficientes', 'La forma vectorial es U′=AU+b(t). Por ello la misma matriz describe el acoplamiento entre componentes.', equality(sp.Matrix(derivatives), matrix * sp.Matrix(variables) + forcing), verified=True)]
    if verify:
        raw_solutions = payload.get('solutions')
        if not isinstance(raw_solutions, list) or len(raw_solutions) != size:
            raise ValueError('Introduce una solución por variable, siguiendo el orden de las ecuaciones.')
        parsed = [parse_expression(item.split('=', 1)[-1], {str(t): t}) for item in raw_solutions]
        candidate = sp.Matrix([expression for expression, _ in parsed])
        raw_domains.extend(constraint for _, constraints in parsed for constraint in constraints)
    else:
        initial_values = sp.Matrix(initial or list(sp.symbols(f'C1:{size + 1}', real=True)))
        fundamental = fundamental_matrix(matrix, t)
        candidate = fundamental * initial_values
        if forcing != sp.zeros(size, 1):
            u = sp.Dummy('u', real=True)
            integrand = (fundamental.subs(t, -u) * forcing.subs(t, u)).applyfunc(simplify)
            particular = fundamental * integrand.applyfunc(lambda term: sp.integrate(term, (u, 0, t)))
            candidate += particular
        candidate = simplify_matrix(candidate)
        steps.append(step('Construir la solución vectorial', 'Calcular la exponencial de la matriz e integrar el forzamiento', 'La derivada de exp(At) es A exp(At). Para el término de entrada, se integra exp(−Au)b(u) y se multiplica por exp(At).', equality(sp.Matrix(variables), candidate), before=fundamental))
    candidate_derivatives = candidate.diff(t)
    subs = dict(zip(variables, candidate))
    subs.update(zip(derivatives, candidate_derivatives))
    residuals = simplify_matrix(original.xreplace(subs))
    valid = all(is_zero(value) for value in residuals)
    verified_bad = any(value.is_zero is False or any(simplify(value.subs(t, q)).is_nonzero for q in (0, 1, -1)) for value in residuals)
    raw_domains = [(value.xreplace(subs), requirement) for value, requirement in raw_domains]
    domain_at_zero = domains_at_point(raw_domains, {}, t, 0)
    initial_checks = [is_zero(simplify(candidate[i].subs(t, 0) - value)) and domain_at_zero is True for i, value in enumerate(initial)]
    status = 'correct' if valid and all(initial_checks) else 'partial' if valid else 'incorrect' if verified_bad else 'indeterminate'
    messages = {
        'correct': 'Todos los residuos del sistema son cero y se cumplen las condiciones introducidas.',
        'partial': 'Los residuos del sistema son cero, pero alguna condición inicial no se verificó.',
        'incorrect': 'Se encontró un residuo no nulo en alguna de las ecuaciones.',
        'indeterminate': 'La sustitución no produjo una comprobación concluyente.',
    }
    steps.append(step('Verificar cada componente', 'Derivar y sustituir vectorialmente', 'Cada residuo debe ser idénticamente cero y cada condición debe cumplirse en t=0.', residuals, verified=valid and all(initial_checks)))
    spectral = matrix.eigenvects()
    return {
        'matrix': pack(matrix), 'forcing': pack(forcing),
        'values': [{**pack(value), 'multiplicity': mult} for value, mult, vectors in spectral],
        'vectors': [{**pack(value), 'basis': [pack(vector) for vector in vectors]} for value, mult, vectors in spectral],
        'solutions': [{**pack(equality(var, expression)), 'expression': str(expression)} for var, expression in zip(variables, candidate)],
        'residuals': [pack(value) for value in residuals], 'conditions': initial_checks, 'restrictions': describe_domains(raw_domains),
        'steps': steps, 'status': status, 'message': messages[status],
    }


def fundamental_matrix(matrix, t):
    if matrix.rows != 2:
        return simplify_matrix((matrix * t).exp())
    identity = sp.eye(2)
    half_trace = matrix.trace() / 2
    traceless = matrix - half_trace * identity
    square = simplify(-traceless.det())
    if is_zero(square):
        core = identity + t * traceless
    elif square.is_positive:
        root = sp.sqrt(square)
        core = sp.cosh(root*t)*identity + sp.sinh(root*t)/root*traceless
    elif square.is_negative:
        root = sp.sqrt(-square)
        core = sp.cos(root*t)*identity + sp.sin(root*t)/root*traceless
    else:
        return simplify_matrix((matrix * t).exp())
    return sp.exp(half_trace*t) * core


def sample(payload):
    x = variable(payload.get('variable'), 'x')
    expression, domains = parse_expression(payload.get('expression'), {str(x): x})
    lower, upper = [finite_number(payload.get(bound, default)) for bound, default in [('min', -5), ('max', 5)]]
    if lower is None or upper is None or upper <= lower or upper - lower > 1000:
        raise ValueError('Especifica un intervalo finito de hasta 1000 unidades.')
    replacements = {}
    constants = payload.get('constants') or {}
    if not isinstance(constants, dict):
        raise ValueError('Las constantes se especifican por nombre y valor.')
    for i, parameter in enumerate(identify_constant_parameters(expression)):
        value = finite_number(constants.get(str(parameter), 1 if i == 0 else 0))
        if value is None or abs(value) > 10**6:
            raise ValueError('Cada constante debe ser un valor real finito dentro del rango admitido.')
        replacements[parameter] = value
    expression = expression.subs(replacements)
    domains = [(operand.subs(replacements), rule) for operand, rule in domains]
    points = []
    previous = None
    for i in range(201):
        xval = lower + (upper - lower) * i / 200
        yval = numeric_call(expression, {x: xval}) if domains_at_point(domains, {}, x, xval) is not False else None
        if yval is not None and abs(yval) > 10**8:
            yval = None
        if previous is not None and yval is not None and previous * yval < 0 and abs(previous - yval) > 1000:
            points.append([(xval + points[-1][0]) / 2, None])
        points.append([xval, yval])
        previous = yval
    return {'points': points, 'constants': {str(key): value for key, value in replacements.items()}, 'restrictions': describe_domains(domains)}


def classify_pde(payload):
    source = payload.get('equation')
    if not isinstance(source, str):
        raise ValueError('Introduce la ecuación diferencial parcial.')
    normalized = normalize(source.replace(r'\partial', '∂'))
    ux, uz, uxx, uxz, uzz, u = sp.symbols('u_x u_z u_xx u_xz u_zz u', real=True)
    x, z = sp.symbols('x z', real=True)
    symbols = {str(value): value for value in (x, z, ux, uz, uxx, uxz, uzz, u)}
    symbols.update({'u_t': uz, 'u_tt': uzz, 'u_xt': uxz, 'u_tx': uxz, 'u_zx': uxz, 't': z})
    replacements = {
        ('x', ''): 'u_x', ('t', ''): 'u_z', ('z', ''): 'u_z',
        ('x', 'x'): 'u_xx', ('t', 't'): 'u_zz', ('z', 'z'): 'u_zz',
        ('x', 'z'): 'u_xz', ('z', 'x'): 'u_xz',
        ('x', 't'): 'u_xz', ('t', 'x'): 'u_xz',
    }
    normalized = re.sub(r'\s+', '', normalized)
    normalized = re.sub(r'∂\^\(?2\)?u/∂([xtz])\^\(?2\)?',
                        lambda m: replacements[(m[1], m[1])], normalized)
    normalized = re.sub(r'∂\^\(?2\)?u/∂([xtz])∂([xtz])',
                        lambda m: replacements[(m[1], m[2])], normalized)
    normalized = re.sub(r'∂u/∂([xtz])',
                        lambda m: replacements[(m[1], '')], normalized)
    parts = normalized.split('=')
    if len(parts) > 2:
        raise ValueError('Introduce una sola igualdad para clasificar la EDP.')
    parsers = [Parser(part, symbols) for part in parts]
    residual = parsers[0].parse() - (parsers[1].parse() if len(parsers) == 2 else 0)
    terms = (uxx, uxz, uzz)
    derivatives = (u, ux, uz, *terms)
    order = 2 if residual.has(*terms) else 1 if residual.has(ux, uz) else 0
    if not order:
        raise ValueError('Usa notación u_x, u_t, u_xx, u_xt y u_tt en las derivadas parciales.')
    degree = None
    try:
        poly = sp.Poly(residual, *terms)
        degree = poly.total_degree() if order == 2 else sp.Poly(residual, ux, uz).total_degree()
    except sp.PolynomialError:
        pass
    all_coefficients = [simplify(sp.diff(residual, term)) for term in derivatives]
    linear = not any(c.has(*derivatives) for c in all_coefficients)
    a, mixed, c = [simplify(sp.diff(residual, term)) for term in terms]
    discriminant = simplify(mixed**2 / 4 - a*c) if order == 2 and not any(c.has(*derivatives) for c in (a, mixed, c)) else None
    category = None
    description = 'La clasificación por el discriminante requiere una parte principal de segundo orden lineal.'
    if discriminant is not None:
        category = 'hiperbólica' if discriminant.is_positive else 'elíptica' if discriminant.is_negative else 'parabólica' if is_zero(discriminant) else 'variable o indeterminada'
        description = f'La EDP se clasifica como {category} según el signo de B²−AC, con el coeficiente mixto igual a 2B.'
    return {
        'type': 'Ecuación diferencial parcial', 'order': order, 'degree': degree, 'linear': linear,
        'homogeneous': is_zero(simplify(residual.subs(dict.fromkeys(derivatives, 0)))) if linear else None,
        'coefficients': ('variables' if any(c.has(x, z) for c in all_coefficients) else 'constantes') if linear else None,
        'pde_type': category, 'discriminant': pack(discriminant) if discriminant is not None else None,
        'has_conditions': bool(payload.get('conditions')), 'methods': [],
        'restrictions': describe_domains([constraint for parser in parsers for constraint in parser.domains]),
        'explanation': description,
    }


def dispatch(action, payload):
    """Ejecuta una operación a partir de un objeto JSON de parámetros."""
    if not isinstance(payload, dict):
        raise ValueError('Se esperaba un objeto JSON con los parámetros.')
    if action == 'classify':
        source = payload.get('equation')
        if isinstance(source, str) and re.search(r'(?:∂|\\partial|u_[xtz])', source):
            return classify_pde(payload)
        ode = ode_from(payload)
        conditions = read_conditions(payload.get('conditions'), ode.x, ode.order)
        return method_info(ode, conditions)[0]
    if action == 'classify_pde':
        return classify_pde(payload)
    if action == 'solve':
        return solve_ode(payload)
    if action == 'verify':
        return verify_ode(payload)
    if action == 'equivalent':
        return equivalent(payload)
    if action in {'laplace', 'inverse_laplace'}:
        return laplace_transform(payload, action == 'inverse_laplace')
    if action == 'wronskian':
        return wronskian(payload)
    if action in {'system', 'verify_system'}:
        return system(payload, action == 'verify_system')
    if action == 'sample':
        return sample(payload)
    raise ValueError('Operación matemática desconocida.')
