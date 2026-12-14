---
title: "Exploring the Sobolev embedding theorem"
date: 2026-12-14
math: true
draft: true
---

On a smooth, compact Riemannian manifold $M$ of dimension $n$ without boundary,
$W^{k,q}(M)$ consists of functions whose weak derivatives through order $k$ belong
to $L^q(M)$. How much more integrability can we get if we ask for fewer derivatives?

## Explore the embedding

Each green band shows the range that gives a continuous embedding
$W^{k,q}(M)\hookrightarrow W^{\ell,p}(M)$ when the other four sliders stay fixed.
Continuous means that the target norm is bounded by a constant times the source norm.
A filled endpoint is included and a hollow endpoint is excluded.
You can pick any stop, including a value outside the green band.
Use the arrow keys after focusing a slider to move one stop at a time.

The order sliders cover the integers from 0 to 6, and the dimension slider
covers 1 to 8. The $p$ and $q$ sliders sample rational exponents and $\infty$.
The stops are evenly spaced. Within each gap, the scale is linear in the
reciprocal exponent, so the last gap reaches $1/\infty=0$.
Below each slider, the formula and evaluated range show how the other
four values determine the shaded interval.

{{< sobolev_embedding >}}

## The rule

First require $k\ge\ell$. If $p\le q$, finite volume gives the inclusion
$L^q(M)\subseteq L^p(M)$ for every derivative through order $\ell$.
If $q<p<\infty$, the embedding holds precisely when
$$
k-\ell\ge n\left(\frac{1}{q}-\frac{1}{p}\right).
$$
For $q<p=\infty$, use $1/\infty=0$ and require $k-\ell>n/q$. Equality
also works at the endpoint $q=1$, $k-\ell=n$. See [Hebey, Section 3.3](https://link.springer.com/chapter/10.1007/BFb0092910)
for the compact manifold setting and [Hunter, Theorem 3.49](https://www.math.ucdavis.edu/~hunter/pdes/pde_notes.pdf#page=82)
for the local estimates.

At the $q=1$ endpoint, apply the fundamental theorem of calculus once per
coordinate to a smooth, compactly supported chart function $v$. The resulting
iterated integral gives $\lVert v\rVert_\infty\le \lVert \partial_1\cdots\partial_n v\rVert_1$.
Apply the estimate to derivatives through order $\ell$, then use a finite
partition of unity and smooth approximation to get the bound on $M$.
[ISEM lecture notes, Section 5.B](https://fan.uni-wuppertal.de/fileadmin/mathe/reine_mathematik/funktionalanalysis/glueck/Sonstiges/2025-10_ISEM29/lecture_notes/ISem_29__Up_to_Chapter_07.pdf#page=105)

## Try these cases

- Start at $k=1$, $\ell=0$, $q=2$, $n=3$. The last valid $p$ is $6$, where
  $1=3(1/2-1/6)$. Move $p$ to $8$ to cross the cutoff.
- Keep $k=1$ and $\ell=0$, then set $n=5$ and $q=3$. Solving
  $1/p\ge 1/3-1/5$ gives $p\le 15/2$. The green band ends at $15/2$,
  between the selectable stops $6$ and $8$.
- Set $n=2$, $k=1$, $\ell=0$ and $q=2$. Every finite $p$ works, while
  a hollow marker excludes $\infty$. With $n=2$ and $\ell=0$ still fixed, set
  $k=2$ and $q=1$ to see that marker fill in.
