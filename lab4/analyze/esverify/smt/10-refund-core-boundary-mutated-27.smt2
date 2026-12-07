(set-option :produce-models true)
(set-option :smt.auto-config false) ; disable automatic self configuration
(set-option :smt.mbqi false) ; disable model-based quantifier instantiation

(declare-sort Func 0) ; function reference
(declare-sort Obj 0) ; object reference
(declare-sort Arr 0) ; array reference

; Values in JavaScript
(declare-datatypes () ((JSVal
  (jsint (intv Int))
  (jsreal (realv Real))
  (jsbool (boolv Bool))
  (jsstr (strv String))
  (jsnull)
  (jsundefined)
  (jsfun (funv Func))
  (jsobj (objv Obj))
  (jsobj_Array (arrv Arr))
    (jsobj_String (String-_str_ JSVal))
)))

(define-fun _tostring ((x JSVal)) String
  (ite (is-jsint x) (int.to.str (intv x))
  (ite (is-jsreal x) (int.to.str (to_int (realv x)))
  (ite (is-jsbool x) (ite (boolv x) "true" "false")
  (ite (is-jsstr x) (strv x)
  (ite (is-jsnull x) "null"
  (ite (is-jsundefined x) "undefined"
  (ite (is-jsfun x) "function () { ... }"
  (ite (is-jsobj_String x) "[object String]"
  (ite (is-jsobj_Array x) "[object Array]"
  "[object Object]"))))))))))

(define-fun _toint ((x JSVal)) Int
  (ite (is-jsint x) (intv x)
  (ite (is-jsreal x) (to_int (realv x))
  (ite (is-jsbool x) (ite (boolv x) 1 0)
  (ite (is-jsstr x) (str.to.int (strv x))
  -1)))))

(define-fun _falsy ((x JSVal)) Bool
  (or (is-jsnull x)
      (is-jsundefined x)
      (and (is-jsint x) (= (intv x) 0))
      (and (is-jsreal x) (= (realv x) 0))
      (and (is-jsbool x) (not (boolv x)))
      (and (is-jsstr x) (= (strv x) ""))))

(define-fun _truthy ((x JSVal)) Bool
  (not (_falsy x)))

; typeof
(define-fun _js-typeof ((x JSVal)) JSVal
  (ite (is-jsint x) (jsstr "number")
  (ite (is-jsreal x) (jsstr "number")
  (ite (is-jsbool x) (jsstr "boolean")
  (ite (is-jsstr x) (jsstr "string")
  (ite (is-jsundefined x) (jsstr "undefined")
  (ite (is-jsfun x) (jsstr "function")
  (jsstr "object"))))))))

; -
(define-fun _js-negative ((x JSVal)) JSVal
  (ite (is-jsint x) (jsint (- (intv x)))
  (ite (is-jsreal x) (jsreal (- (realv x)))
  jsundefined)))

; +
(define-fun _js-positive ((x JSVal)) JSVal
  (ite (is-jsint x) x
  (ite (is-jsreal x) x
  jsundefined)))

; !
(define-fun _js-not ((x JSVal)) JSVal
  (jsbool (_falsy x)))

; ~
(define-fun _js-bnot ((x JSVal)) JSVal
  (ite (is-jsint x) (jsint (bv2int (bvneg ((_ int2bv 32) (intv x)))))
  jsundefined))

; void
(define-fun _js-void ((x JSVal)) JSVal
  jsundefined)

; ==
(define-fun _js-eq ((a JSVal) (b JSVal)) JSVal
  (jsbool (= a b)))

; !=
(define-fun _js-neq ((a JSVal) (b JSVal)) JSVal
  (jsbool (not (= a b))))

; <
(define-fun _js_lt ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsbool (< (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsbool (< (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsbool (< (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsbool (< (realv a) (realv b)))
  (jsbool false))))))

; <=
(define-fun _js_leq ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsbool (<= (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsbool (<= (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsbool (<= (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsbool (<= (realv a) (realv b)))
  (jsbool false))))))

; >
(define-fun _js_gt ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsbool (> (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsbool (> (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsbool (> (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsbool (> (realv a) (realv b)))
  (jsbool false))))))

; >=
(define-fun _js-geq ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsbool (>= (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsbool (>= (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsbool (>= (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsbool (>= (realv a) (realv b)))
  (jsbool false))))))

; +
(define-fun _js-plus ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsint (+ (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsreal (+ (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsreal (+ (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsreal (+ (realv a) (realv b)))
  (ite (and (is-jsstr a) (is-jsstr b)) (jsstr (str.++ (strv a) (strv b)))
  jsundefined))))))

; -
(define-fun _js-minus ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsint (- (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsreal (- (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsreal (- (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsreal (- (realv a) (realv b)))
  jsundefined)))))

; *
(define-fun _js-multiply ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsint (* (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsreal (* (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsreal (* (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsreal (* (realv a) (realv b)))
  jsundefined)))))

; /
(define-fun _js-divide ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b))
    (ite (is_int (/ (intv a) (intv b))) (jsint (/ (intv a) (intv b)))
                                        (jsreal (/ (intv a) (intv b))))
  (ite (and (is-jsint a) (is-jsreal b)) (jsreal (/ (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsreal (/ (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsreal (/ (realv a) (realv b)))
  jsundefined)))))

; %
(define-fun _js-mod ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b)) (jsint (rem (intv a) (intv b)))
  (ite (and (is-jsint a) (is-jsreal b)) (jsreal (rem (intv a) (realv b)))
  (ite (and (is-jsreal a) (is-jsint b)) (jsreal (rem (realv a) (intv b)))
  (ite (and (is-jsreal a) (is-jsreal b)) (jsreal (rem (realv a) (realv b)))
  jsundefined)))))

; <<
(define-fun _js-lshift ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b))
    (jsint (bv2int (bvshl ((_ int2bv 32) (intv a)) ((_ int2bv 32) (intv b)))))
  jsundefined))

; >>
(define-fun _js-rshift ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b))
    (jsint (bv2int (bvashr ((_ int2bv 32) (intv a)) ((_ int2bv 32) (intv b)))))
  jsundefined))

; >>>
(define-fun _js-rzshift ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b))
    (jsint (bv2int (bvlshr ((_ int2bv 32) (intv a)) ((_ int2bv 32) (intv b)))))
  jsundefined))

; |
(define-fun _js-bor ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b))
    (jsint (bv2int (bvor ((_ int2bv 32) (intv a)) ((_ int2bv 32) (intv b)))))
  jsundefined))

; ^
(define-fun _js-bxor ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b))
    (jsint (bv2int (bvxor ((_ int2bv 32) (intv a)) ((_ int2bv 32) (intv b)))))
  jsundefined))

; &
(define-fun _js-band ((a JSVal) (b JSVal)) JSVal
  (ite (and (is-jsint a) (is-jsint b))
    (jsint (bv2int (bvand ((_ int2bv 32) (intv a)) ((_ int2bv 32) (intv b)))))
  jsundefined))

; Heap

(declare-sort Loc 0)
(define-sort Heap () (Array Loc JSVal))

; Functions

(declare-fun pre0 (JSVal Heap JSVal) Bool)
(declare-fun post0 (JSVal Heap JSVal) Bool)
(declare-fun app0 (JSVal Heap JSVal) JSVal)
(declare-fun eff0 (JSVal Heap JSVal) Heap)


(declare-fun pre1 (JSVal Heap JSVal JSVal) Bool)
(declare-fun post1 (JSVal Heap JSVal JSVal) Bool)
(declare-fun app1 (JSVal Heap JSVal JSVal) JSVal)
(declare-fun eff1 (JSVal Heap JSVal JSVal) Heap)


(declare-fun pre2 (JSVal Heap JSVal JSVal JSVal) Bool)
(declare-fun post2 (JSVal Heap JSVal JSVal JSVal) Bool)
(declare-fun app2 (JSVal Heap JSVal JSVal JSVal) JSVal)
(declare-fun eff2 (JSVal Heap JSVal JSVal JSVal) Heap)


(declare-fun pre3 (JSVal Heap JSVal JSVal JSVal JSVal) Bool)
(declare-fun post3 (JSVal Heap JSVal JSVal JSVal JSVal) Bool)
(declare-fun app3 (JSVal Heap JSVal JSVal JSVal JSVal) JSVal)
(declare-fun eff3 (JSVal Heap JSVal JSVal JSVal JSVal) Heap)


(declare-fun pre4 (JSVal Heap JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun post4 (JSVal Heap JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun app4 (JSVal Heap JSVal JSVal JSVal JSVal JSVal) JSVal)
(declare-fun eff4 (JSVal Heap JSVal JSVal JSVal JSVal JSVal) Heap)


(declare-fun pre5 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun post5 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun app5 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal) JSVal)
(declare-fun eff5 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal) Heap)


(declare-fun pre6 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun post6 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun app6 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal) JSVal)
(declare-fun eff6 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Heap)


(declare-fun pre7 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun post7 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun app7 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) JSVal)
(declare-fun eff7 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Heap)


(declare-fun pre8 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun post8 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun app8 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) JSVal)
(declare-fun eff8 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Heap)


(declare-fun pre9 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun post9 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Bool)
(declare-fun app9 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) JSVal)
(declare-fun eff9 (JSVal Heap JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal JSVal) Heap)


; Objects
(declare-datatypes () ((ClassName
  (c_Object)
  (c_Function)
  (c_ObjectLiteral)
  (c_String)
  (c_Array))))

(declare-fun objproperties (Obj) (Array String Bool))
(declare-fun objfield (Obj String) JSVal)
(declare-fun arrlength (Arr) Int)
(declare-fun arrelems (Arr Int) JSVal)


(define-fun instanceof ((obj JSVal) (cls ClassName)) Bool
  (or (and (is-jsobj obj) (= cls c_Object))
      (and (is-jsobj obj) (= cls c_ObjectLiteral))
      (and (is-jsfun obj) (= cls c_Object))
      (and (is-jsfun obj) (= cls c_Function))
      (and (is-jsobj_String obj) (= cls c_Object))
      (and (is-jsobj_String obj) (= cls c_String))
      (and (is-jsobj_Array obj) (= cls c_Object))
      (and (is-jsobj_Array obj) (= cls c_Array))
))

; Methods
(declare-fun v_String.substr () JSVal)
(declare-fun v_String.substring () JSVal)
(declare-fun v_Array.slice () JSVal)


(define-fun has ((obj JSVal) (prop JSVal)) Bool
  (or (and (is-jsobj obj) (select (objproperties (objv obj)) (_tostring prop)))
      (and (is-jsstr obj) (= (_tostring prop) "length"))
      (and (is-jsstr obj) (is-jsint prop) (>= (intv prop) 0) (< (intv prop) (str.len (strv obj))))
      (and (is-jsstr obj) (is-jsreal prop) (is_int (realv prop))
                          (>= (realv prop) 0) (< (realv prop) (str.len (strv obj))))
      (and (is-jsstr obj) (>= (str.to.int (_tostring prop)) 0)
                          (< (str.to.int (_tostring prop)) (str.len (strv obj))))
      (and (is-jsstr obj) (= (_tostring prop) "substr"))
      (and (is-jsstr obj) (= (_tostring prop) "substring"))
      (and (is-jsobj_String obj) (= (_tostring prop) "length"))
      (and (is-jsobj_String obj) (is-jsint prop) (>= (intv prop) 0) (< (intv prop) (str.len (strv (String-_str_ obj)))))
      (and (is-jsobj_String obj) (is-jsreal prop) (is_int (realv prop))
                                 (>= (realv prop) 0) (< (realv prop) (str.len (strv (String-_str_ obj)))))
      (and (is-jsobj_String obj) (>= (str.to.int (_tostring prop)) 0)
                                 (< (str.to.int (_tostring prop)) (str.len (strv (String-_str_ obj)))))
      (and (is-jsobj_Array obj) (= (_tostring prop) "length"))
      (and (is-jsobj_Array obj) (is-jsint prop) (>= (intv prop) 0) (< (intv prop) (arrlength (arrv obj))))
      (and (is-jsobj_Array obj) (is-jsreal prop) (is_int (realv prop))
                                (>= (realv prop) 0) (< (realv prop) (arrlength (arrv obj))))
      (and (is-jsobj_Array obj) (>= (str.to.int (_tostring prop)) 0)
                                (< (str.to.int (_tostring prop)) (arrlength (arrv obj))))
      (and (is-jsobj_String obj) (= (_tostring prop) "_str_"))
      (and (is-jsobj_String obj) (= (_tostring prop) "substr"))
      (and (is-jsobj_String obj) (= (_tostring prop) "substring"))
      (and (is-jsobj_Array obj) (= (_tostring prop) "slice"))
))

(define-fun field ((obj JSVal) (prop JSVal)) JSVal
  (ite (and (is-jsobj obj) (select (objproperties (objv obj)) (_tostring prop)))
       (objfield (objv obj) (_tostring prop))
  (ite (and (is-jsstr obj) (= (_tostring prop) "length")) (jsint (str.len (strv obj)))
  (ite (and (is-jsstr obj) (is-jsint prop) (>= (intv prop) 0) (< (intv prop) (str.len (strv obj))))
       (jsstr (str.at (strv obj) (intv prop)))
  (ite (and (is-jsstr obj) (is-jsreal prop) (is_int (realv prop))
       (>= (realv prop) 0) (< (realv prop) (str.len (strv obj))))
       (jsstr (str.at (strv obj) (to_int (realv prop))))
  (ite (and (is-jsstr obj)
            (>= (str.to.int (_tostring prop)) 0)
            (< (str.to.int (_tostring prop)) (str.len (strv obj))))
       (jsstr (str.at (strv obj) (str.to.int (_tostring prop))))
  (ite (and (is-jsstr obj) (= (_tostring prop) "substr")) v_String.substr
  (ite (and (is-jsstr obj) (= (_tostring prop) "substring")) v_String.substring
  (ite (and (is-jsobj_String obj) (= (_tostring prop) "length")) (jsint (str.len (strv (String-_str_ obj))))
  (ite (and (is-jsobj_String obj) (is-jsint prop)
            (>= (intv prop) 0)
            (< (intv prop) (str.len (strv (String-_str_ obj)))))
       (jsstr (str.at (strv (String-_str_ obj)) (intv prop)))
  (ite (and (is-jsobj_String obj) (is-jsreal prop) (is_int (realv prop))
            (>= (realv prop) 0)
            (< (realv prop) (str.len (strv (String-_str_ obj)))))
       (jsstr (str.at (strv (String-_str_ obj)) (to_int (realv prop))))
  (ite (and (is-jsobj_String obj)
            (>= (str.to.int (_tostring prop)) 0)
            (< (str.to.int (_tostring prop)) (str.len (strv (String-_str_ obj)))))
       (jsstr (str.at (strv (String-_str_ obj)) (str.to.int (_tostring prop))))
  (ite (and (is-jsobj_Array obj) (= (_tostring prop) "length")) (jsint (arrlength (arrv obj)))
  (ite (and (is-jsobj_Array obj) (is-jsint prop)
       (>= (intv prop) 0) (< (intv prop) (arrlength (arrv obj))))
       (arrelems (arrv obj) (intv prop))
  (ite (and (is-jsobj_Array obj) (is-jsreal prop) (is_int (realv prop))
       (>= (realv prop) 0) (< (realv prop) (arrlength (arrv obj))))
       (arrelems (arrv obj) (to_int (realv prop)))
  (ite (and (is-jsobj_Array obj)
            (>= (str.to.int (_tostring prop)) 0)
            (< (str.to.int (_tostring prop)) (arrlength (arrv obj))))
       (arrelems (arrv obj) (str.to.int (_tostring prop)))
  (ite (and (is-jsobj_String obj) (= (_tostring prop) "_str_")) (String-_str_ obj)
  (ite (and (is-jsobj_String obj) (= (_tostring prop) "substr")) v_String.substr
  (ite (and (is-jsobj_String obj) (= (_tostring prop) "substring")) v_String.substring
  (ite (and (is-jsobj_Array obj) (= (_tostring prop) "slice")) v_Array.slice
  jsundefined
))))))))))))))))))))

; Declarations
(declare-fun h_0 () Heap)
(declare-fun h_1 () Heap)
(declare-fun h_2 () Heap)



(declare-fun v__tmp_0 () JSVal)
(declare-fun v__this_0 () JSVal)
(declare-fun v__tmp_1 () JSVal)
(declare-fun v_Number () JSVal)
(declare-fun v__this_1 () JSVal)
(declare-fun v__this_2 () JSVal)
(declare-fun v__this_3 () JSVal)
(declare-fun v__tmp_2 () JSVal)
(declare-fun v__this_4 () JSVal)
(declare-fun v__tmp_3 () JSVal)
(declare-fun v__this_5 () JSVal)
(declare-fun v__tmp_4 () JSVal)
(declare-fun v__this_6 () JSVal)
(declare-fun v__tmp_5 () JSVal)
(declare-fun v_Math () JSVal)
(declare-fun v_parseInt () JSVal)
(declare-fun v__this_7 () JSVal)
(declare-fun v__tmp_6 () JSVal)
(declare-fun v__this_8 () JSVal)
(declare-fun v__tmp_7 () JSVal)
(declare-fun v_console () JSVal)
(declare-fun v_alert () JSVal)
(declare-fun v__this_9 () JSVal)
(declare-fun v_refundQuote () JSVal)
(declare-fun v__this_10 () JSVal)
(declare-fun v_order () JSVal)
(declare-fun v_startsAt () JSVal)
(declare-fun v_now () JSVal)
(declare-fun v__tmp_8 () JSVal)
(declare-fun v__tmp_9 () JSVal)
(declare-fun v_until () JSVal)
(declare-fun v__tmp_10 () JSVal)
(declare-fun v_percent () JSVal)
(declare-fun v_fee () JSVal)
(declare-fun v__tmp_11 () JSVal)
(declare-fun v__tmp_12 () JSVal)
(declare-fun v__tmp_13 () JSVal)
(declare-fun v__tmp_14 () JSVal)
(declare-fun v__tmp_15 () JSVal)


; Verification condition

(assert (_truthy (_js-eq (_js-typeof v__tmp_0) (jsstr "function"))))
(assert (pre1 v__tmp_0 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))))
(assert (or (not (post1 v__tmp_0 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (and (= v__tmp_12 (jsbool (is-jsint (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))))) (= v__tmp_12 (app1 v__tmp_0 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (= h_1 (eff1 v__tmp_0 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))))))
(assert (instanceof v__tmp_1 c_ObjectLiteral))
(assert (= (objproperties (objv v__tmp_1)) (store ((as const (Array String Bool)) false) "isInteger" true)))
(assert (= (field v__tmp_1 (jsstr "isInteger")) v__tmp_0))
(assert (= v_Number v__tmp_1))
(assert (_truthy (_js-eq (_js-typeof v_String.substr) (jsstr "function"))))
(assert (_truthy (_js-eq (_js-typeof v_String.substring) (jsstr "function"))))
(assert (or (not (or (is-jsstr v_order) (instanceof v_order c_String))) (_truthy (_js-eq (_js-typeof v_order) (jsstr "string"))) (_truthy (_js-eq (_js-typeof (field v_order (jsstr "_str_"))) (jsstr "string")))))
(assert (or (not (or (is-jsstr v_Math) (instanceof v_Math c_String))) (_truthy (_js-eq (_js-typeof v_Math) (jsstr "string"))) (_truthy (_js-eq (_js-typeof (field v_Math (jsstr "_str_"))) (jsstr "string")))))
(assert (or (not (or (is-jsstr v_order) (instanceof v_order c_String))) (_truthy (_js-eq (_js-typeof v_order) (jsstr "string"))) (_truthy (_js-eq (_js-typeof (field v_order (jsstr "_str_"))) (jsstr "string")))))
(assert (or (not (or (is-jsstr v__tmp_8) (instanceof v__tmp_8 c_String))) (_truthy (_js-eq (_js-typeof v__tmp_8) (jsstr "string"))) (_truthy (_js-eq (_js-typeof (field v__tmp_8 (jsstr "_str_"))) (jsstr "string")))))
(assert (_truthy (_js-eq (_js-typeof v_Array.slice) (jsstr "function"))))
(assert (or (not (instanceof v_order c_Array)) (_truthy (_js-geq (field v_order (jsstr "length")) (jsint 0)))))
(assert (or (not (instanceof v_Math c_Array)) (_truthy (_js-geq (field v_Math (jsstr "length")) (jsint 0)))))
(assert (or (not (instanceof v_order c_Array)) (_truthy (_js-geq (field v_order (jsstr "length")) (jsint 0)))))
(assert (or (not (instanceof v__tmp_8 c_Array)) (_truthy (_js-geq (field v__tmp_8 (jsstr "length")) (jsint 0)))))
(assert (_truthy (_js-eq (_js-typeof v__tmp_2) (jsstr "function"))))
(assert (_truthy (_js-eq (_js-typeof v__tmp_3) (jsstr "function"))))
(assert (_truthy (_js-eq (_js-typeof v__tmp_4) (jsstr "function"))))
(assert (or (not (_truthy (_js-eq (_js-typeof (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))) (jsstr "number")))) (pre1 v__tmp_4 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))))
(assert (or (not (and (_truthy (_js-eq (_js-typeof (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))) (jsstr "number"))) (post1 v__tmp_4 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))))) (and (= v__tmp_13 (jsint (_toint (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))))) (= v__tmp_13 (app1 v__tmp_4 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (= h_1 (eff1 v__tmp_4 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))))))
(assert (instanceof v__tmp_5 c_ObjectLiteral))
(assert (= (objproperties (objv v__tmp_5)) (store (store (store ((as const (Array String Bool)) false) "trunc" true) "random" true) "max" true)))
(assert (= (field v__tmp_5 (jsstr "max")) v__tmp_2))
(assert (= (field v__tmp_5 (jsstr "random")) v__tmp_3))
(assert (= (field v__tmp_5 (jsstr "trunc")) v__tmp_4))
(assert (= v_Math v__tmp_5))
(assert (_truthy (_js-eq (_js-typeof v_parseInt) (jsstr "function"))))
(assert (_truthy (_js-eq (_js-typeof v__tmp_6) (jsstr "function"))))
(assert (pre1 v__tmp_6 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))))
(assert (or (not (post1 v__tmp_6 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (and (= v__tmp_14 (app1 v__tmp_6 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (_truthy (_js-eq (app1 v__tmp_6 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))) jsundefined)) (= h_1 (eff1 v__tmp_6 h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))))))
(assert (instanceof v__tmp_7 c_ObjectLiteral))
(assert (= (objproperties (objv v__tmp_7)) (store ((as const (Array String Bool)) false) "log" true)))
(assert (= (field v__tmp_7 (jsstr "log")) v__tmp_6))
(assert (= v_console v__tmp_7))
(assert (_truthy (_js-eq (_js-typeof v_alert) (jsstr "function"))))
(assert (pre1 v_alert h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))))
(assert (or (not (post1 v_alert h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (and (= v__tmp_15 (app1 v_alert h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (_truthy (_js-eq (app1 v_alert h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))) jsundefined)) (= h_1 (eff1 v_alert h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))))))
(assert (_truthy (_js-eq (_js-typeof v_refundQuote) (jsstr "function"))))
(assert (_truthy (_js-eq (_js-typeof v_order) (jsstr "object"))))
(assert (_truthy (_js-neq v_order jsnull)))
(assert (_truthy (_js-eq (_js-typeof (field v_order (jsstr "state"))) (jsstr "string"))))
(assert (_truthy (_js-eq (_js-typeof (field v_order (jsstr "full_refund"))) (jsstr "boolean"))))
(assert (_truthy (jsbool (is-jsint (field v_order (jsstr "paid_cents"))))))
(assert (_truthy (_js-geq (field v_order (jsstr "paid_cents")) (jsint 1))))
(assert (_truthy (_js_leq (field v_order (jsstr "paid_cents")) (jsint 100000000))))
(assert (_truthy (jsbool (is-jsint v_startsAt))))
(assert (_truthy (jsbool (is-jsint v_now))))
(assert (_truthy (_js-geq v_startsAt (jsint 0))))
(assert (_truthy (_js_leq v_startsAt (jsint 2100000000000))))
(assert (_truthy (_js-geq v_now (jsint 0))))
(assert (_truthy (_js_leq v_now (jsint 2100000000000))))
(assert (or (not (_truthy (_js-neq (field v_order (jsstr "state")) (jsstr "issued")))) (and (instanceof v__tmp_9 c_ObjectLiteral) (= (objproperties (objv v__tmp_9)) (store (store (store ((as const (Array String Bool)) false) "refundCents" true) "feeCents" true) "allowed" true)) (= (field v__tmp_9 (jsstr "allowed")) (jsbool false)) (= (field v__tmp_9 (jsstr "feeCents")) (jsint 0)) (= (field v__tmp_9 (jsstr "refundCents")) (jsint 0)) (= v__tmp_8 v__tmp_9))))
(assert (or (_truthy (_js-neq (field v_order (jsstr "state")) (jsstr "issued"))) (= v_until (_js-minus v_startsAt v_now))))
(assert (or (_truthy (_js-neq (field v_order (jsstr "state")) (jsstr "issued"))) (not (_truthy (ite (_truthy (_js-not (field v_order (jsstr "full_refund")))) (_js_leq v_until (jsint 259200000)) (_js-not (field v_order (jsstr "full_refund")))))) (and (instanceof v__tmp_10 c_ObjectLiteral) (= (objproperties (objv v__tmp_10)) (store (store (store ((as const (Array String Bool)) false) "refundCents" true) "feeCents" true) "allowed" true)) (= (field v__tmp_10 (jsstr "allowed")) (jsbool false)) (= (field v__tmp_10 (jsstr "feeCents")) (jsint 0)) (= (field v__tmp_10 (jsstr "refundCents")) (jsint 0)) (= v__tmp_8 v__tmp_10))))
(assert (or (_truthy (_js-neq (field v_order (jsstr "state")) (jsstr "issued"))) (_truthy (ite (_truthy (_js-not (field v_order (jsstr "full_refund")))) (_js_leq v_until (jsint 259200000)) (_js-not (field v_order (jsstr "full_refund"))))) (= v_percent (ite (_truthy (field v_order (jsstr "full_refund"))) (jsint 0) (ite (_truthy (_js_gt v_until (jsint 604800000))) (jsint 20) (jsint 40))))))
(assert (or (not (or (_truthy (_js-neq (field v_order (jsstr "state")) (jsstr "issued"))) (_truthy (ite (_truthy (_js-not (field v_order (jsstr "full_refund")))) (_js_leq v_until (jsint 259200000)) (_js-not (field v_order (jsstr "full_refund"))))))) (= h_2 h_1)))
(assert (or (_truthy (_js-neq (field v_order (jsstr "state")) (jsstr "issued"))) (_truthy (ite (_truthy (_js-not (field v_order (jsstr "full_refund")))) (_js_leq v_until (jsint 259200000)) (_js-not (field v_order (jsstr "full_refund"))))) (and (post1 (field v_Math (jsstr "trunc")) h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100))) (= h_2 (eff1 (field v_Math (jsstr "trunc")) h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))) (= v_fee (app1 (field v_Math (jsstr "trunc")) h_1 v_Math (_js-divide (_js-plus (_js-multiply (field v_order (jsstr "paid_cents")) v_percent) (jsint 50)) (jsint 100)))))))
(assert (or (_truthy (_js-neq (field v_order (jsstr "state")) (jsstr "issued"))) (_truthy (ite (_truthy (_js-not (field v_order (jsstr "full_refund")))) (_js_leq v_until (jsint 259200000)) (_js-not (field v_order (jsstr "full_refund"))))) (and (instanceof v__tmp_11 c_ObjectLiteral) (= (objproperties (objv v__tmp_11)) (store (store (store (store ((as const (Array String Bool)) false) "refundCents" true) "feeCents" true) "percent" true) "allowed" true)) (= (field v__tmp_11 (jsstr "allowed")) (jsbool true)) (= (field v__tmp_11 (jsstr "percent")) v_percent) (= (field v__tmp_11 (jsstr "feeCents")) v_fee) (= (field v__tmp_11 (jsstr "refundCents")) (_js-minus (field v_order (jsstr "paid_cents")) v_fee)) (= v__tmp_8 v__tmp_11))))
(assert (= v__tmp_8 (app3 v_refundQuote h_1 v__this_10 v_order v_startsAt v_now)))
(assert (not (or (not (_truthy (field v__tmp_8 (jsstr "allowed")))) (and (_truthy (_js-geq (field v__tmp_8 (jsstr "feeCents")) (jsint 0))) (_truthy (_js-geq (field v__tmp_8 (jsstr "refundCents")) (jsint 0))) (_truthy (_js_leq (field v__tmp_8 (jsstr "refundCents")) (field v_order (jsstr "paid_cents")))) (_truthy (_js-eq (_js-plus (field v__tmp_8 (jsstr "refundCents")) (field v__tmp_8 (jsstr "feeCents"))) (field v_order (jsstr "paid_cents"))))))))


(check-sat)
(get-model)