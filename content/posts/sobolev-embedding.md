---
title: "Exploring (part of) the Sobolev embedding theorem"
date: 2026-12-14
math: true
draft: true
---

On a smooth, compact Riemannian manifold $M$ of dimension $n$ without boundary, $W^{k,q}(M)$ consists of functions whose weak derivatives through order $k$ belong to $L^q(M)$.
How much more integrability can we get if we ask for fewer derivatives?

## Some basic facts

It follows directly from the definition that
$$
W^{k,p}(M) \hookrightarrow W^{\ell, p}(M) \quad \text{ if } k \ge \ell.
$$
A compact manifold has finite volume; we can exploit this together with Hölder's inequality to conclude that
$$
L^q(M) \hookrightarrow L^p(M) \quad \text{ if } 1 \le p \le q \le \infty.
$$
Since we can apply Hölder's inequality to higher order derivatives as well, we have
$$
W^{k,q}(M) \hookrightarrow W^{\ell, p}(M), \quad \text{ if both } k \ge \ell \text { and } q \ge p.
$$
So the following sorts of embeddings hold for relatively trivial reasons:

$$
\begin{CD}
{} @. \vdots @. \vdots @. \vdots @. \vdots \\\\
@. @VVV @VVV @VVV @VVV \\\\
\cdots @>{}>{}> W^{3,3} @>{}>{}> W^{2,3} @>{}>{}> W^{1,3} @>{}>{}> W^{0,3} \\\\
@. @VVV @VVV @VVV @VVV \\\\
{} @. \\{ W^{3,r} \\} @. \\{ W^{2,r} \\} @. \\{ W^{1,r} \\} @. \\{ W^{0,r} \\} \\\\
@. @VVV @VVV @VVV @VVV \\\\
\cdots @>{}>{}> W^{3,2} @>{}>{}> W^{2,2} @>{}>{}> W^{1,2} @>{}>{}> W^{0,2} \\\\
@. @VVV @VVV @VVV @VVV \\\\
{} @. \\{ W^{3,r} \\} @. \\{ W^{2,r} \\} @. \\{ W^{1,r} \\} @. \\{ W^{0,r} \\} \\\\
@. @VVV @VVV @VVV @VVV \\\\
\cdots @>{}>{}> W^{3,1} @>{}>{}> W^{2,1} @>{}>{}> W^{1,1} @>{}>{}> W^{0,1}
\end{CD}
$$

([Open this diagram in quiver](https://q.uiver.app/#q=WzAsMjcsWzEsMSwiV157MywzfSJdLFsyLDEsIldeezIsM30iXSxbMSwzLCJXXnszLDJ9Il0sWzIsMywiV157MiwyfSJdLFszLDUsIldeezEsMX0iXSxbMiw1LCJXXnsyLDF9Il0sWzEsNSwiV157MywxfSJdLFszLDEsIldeezEsM30iXSxbMywzLCJXXnsxLDJ9Il0sWzQsNSwiV157MCwxfSJdLFs0LDMsIldeezAsMn0iXSxbNCwxLCJXXnswLDN9Il0sWzQsMCwiXFx2ZG90cyJdLFszLDAsIlxcdmRvdHMiXSxbMiwwLCJcXHZkb3RzIl0sWzEsMCwiXFx2ZG90cyJdLFswLDEsIlxcY2RvdHMiXSxbMCwzLCJcXGNkb3RzIl0sWzAsNSwiXFxjZG90cyJdLFsxLDIsIlxceyBXXnszLHJ9IFxcfSJdLFsyLDIsIlxceyBXXnsyLHJ9IFxcfSJdLFszLDIsIlxceyBXXnsxLHJ9IFxcfSJdLFs0LDIsIlxceyBXXnswLHJ9IFxcfSJdLFsxLDQsIlxceyBXXnszLHJ9IFxcfSJdLFsyLDQsIlxceyBXXnsyLHJ9IFxcfSJdLFszLDQsIlxceyBXXnsxLHJ9IFxcfSJdLFs0LDQsIlxceyBXXnswLHJ9IFxcfSJdLFswLDFdLFsyLDNdLFs2LDVdLFs1LDRdLFszLDhdLFsxLDddLFs3LDExXSxbOCwxMF0sWzQsOV0sWzEyLDExXSxbMTMsN10sWzE0LDFdLFsxNSwwXSxbMTYsMF0sWzE3LDJdLFsxOCw2XSxbMTksMl0sWzIsMjNdLFsyMyw2XSxbMjQsNV0sWzMsMjRdLFsyMCwzXSxbMCwxOV0sWzEsMjBdLFs3LDIxXSxbMTEsMjJdLFsyMiwxMF0sWzEwLDI2XSxbMjYsOV0sWzI1LDRdLFs4LDI1XSxbMjEsOF1d).)

Note that vertically there are continua of function spaces.

However, the Sobolev embedding theorem says that we can decrease the differentiability order while increasing the integrability exponent.
That is, we can trade differentiability for integrability.


## The Sobolev Embedding Theorem for compact manifolds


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

## Explore the embedding

Each green band shows the range that gives a continuous embedding
$W^{k,q}(M)\hookrightarrow W^{\ell,p}(M)$ when the other four sliders stay fixed.
Continuous means that the target norm is bounded by a constant times the source norm.
A filled endpoint is included and a hollow endpoint is excluded.
You can pick any stop, including a value outside the green band.
Use the arrow keys after focusing a slider to move one stop at a time.

{{< sobolev_embedding >}}

The order sliders cover the integers from 0 to 6, and the dimension slider
covers 1 to 8. The $p$ and $q$ sliders sample rational exponents and $\infty$.
The stops are evenly spaced. Within each gap, the scale is linear in the
reciprocal exponent, so the last gap reaches $1/\infty=0$.
Below each slider, the formula and evaluated range show how the other
four values determine the shaded interval.

