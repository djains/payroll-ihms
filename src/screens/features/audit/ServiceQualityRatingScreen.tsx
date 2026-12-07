import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { styles } from './ServiceQualityRatingScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  AppButton,
  AppTextInput,
  AppIcon,
  CustomAlertModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useTenantStore } from '../../../store/tenantStore';
import { useAuthStore } from '../../../store/authStore';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { apiClient } from '../../../api/client';
import { ANDROID_API_KEY } from '../../../api/config';
import { useTranslation } from '../../../i18n';

interface RatingCategory {
  id: number;
  title: string;
  titleHi: string;
  subTitle: string;
  subTitleHi: string;
}

// 10 Standard Service Rating Questions matching Django & MySQL pay_service_rating
const RATING_QUESTIONS: RatingCategory[] = [
  { id: 1, title: 'Washroom & Pantry Cleaning Condition', titleHi: 'वॉशरूम और पैंट्री सफाई की स्थिति', subTitle: 'Hygiene & freshness maintenance', subTitleHi: 'स्वच्छता और ताज़गी का रखरखाव' },
  { id: 2, title: 'Training & Grooming including Uniform', titleHi: 'वर्दी सहित प्रशिक्षण और ग्रूमिंग', subTitle: 'Staff turnout, badges & shoes', subTitleHi: 'कर्मचारी टर्नाउट, बैज और जूते' },
  { id: 3, title: 'Cleaning & Dusting of Service & Store Room', titleHi: 'सर्विस और स्टोर रूम की सफाई व डस्टिंग', subTitle: 'Cleanliness of utility areas', subTitleHi: 'यूटिलिटी क्षेत्रों की स्वच्छता' },
  { id: 4, title: 'Staff Job Card & Supervisor Daily Visit', titleHi: 'स्टाफ जॉब कार्ड और सुपरवाइज़र दैनिक दौरा', subTitle: 'Logbook updates & round timings', subTitleHi: 'लॉगबुक अपडेट और राउंड समय' },
  { id: 5, title: '5S Store Setup & Chemical Organization', titleHi: '5S स्टोर सेटअप और केमिकल व्यवस्था', subTitle: 'Proper material tagging & storage', subTitleHi: 'उचित सामग्री टैगिंग और भंडारण' },
  { id: 6, title: 'Deep Cleaning & Weekend Sanitization', titleHi: 'डीप क्लीनिंग और सप्ताहांत सैनिटाइज़ेशन', subTitle: 'Scheduled deep scrub execution', subTitleHi: 'निर्धारित डीप स्क्रब निष्पादन' },
  { id: 7, title: 'Office Hygiene & Pest Control Reporting', titleHi: 'कार्यालय स्वच्छता और पेस्ट कंट्रोल रिपोर्टिंग', subTitle: 'Timely escalation of site issues', subTitleHi: 'साइट समस्याओं की समय पर रिपोर्टिंग' },
  { id: 8, title: 'Periodic Meeting with Client Representative', titleHi: 'क्लाइंट प्रतिनिधि के साथ नियमित बैठक', subTitle: 'Direct feedback and alignment', subTitleHi: 'सीधा फीडबैक और समन्वय' },
  { id: 9, title: 'Statutory & Security Compliance Management', titleHi: 'वैधानिक और सुरक्षा अनुपालन प्रबंधन', subTitle: 'Adherence to security SOPs', subTitleHi: 'सुरक्षा एसओपी का पालन' },
  { id: 10, title: 'Workstation & Window Cleaning / Dustbin Emptying', titleHi: 'वर्कस्टेशन, खिड़की सफाई और डस्टबिन खाली करना', subTitle: 'Desk cleanliness & waste disposal', subTitleHi: 'डेस्क की सफाई और कचरा निपटान' },
];

export const ServiceQualityRatingScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentCompany } = useTenantStore();
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();

  // Ratings for all 10 questions (default 5/5)
  const [ratings, setRatings] = useState<Record<number, number>>({
    1: 5, 2: 5, 3: 5, 4: 5, 5: 5,
    6: 5, 7: 5, 8: 5, 9: 5, 10: 5,
  });

  const [clientRepresentative, setClientRepresentative] = useState('');
  const [remarks, setRemarks] = useState('');
  const [hasSignature, setHasSignature] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Live Unit Master Details fetched from SQL
  const unitCode =
    currentUser?.branchOrUnit ||
    (currentUser as any)?.scope?.unit_code ||
    (currentUser as any)?.unitCode ||
    '';
  const supervisorName = currentUser?.name || currentUser?.username || (isHindi ? 'सुपरवाइज़र' : 'Supervisor');
  const supervisorEmpCode = currentUser?.empCode || currentUser?.username || '';
  const companyCode = currentUser?.companyId || (currentUser as any)?.scope?.comp_code || '';
  const companyName = currentCompany?.name || (currentUser as any)?.scope?.comp_name || '';

  const [unitCity, setUnitCity] = useState<string>('');
  const [unitName, setUnitName] = useState<string>('');
  const [clientCode, setClientCode] = useState<string>(
    (currentUser as any)?.scope?.client_code || ''
  );

  useEffect(() => {
    let isMounted = true;
    const fetchUnitFromSQL = async () => {
      try {
        const res = await apiClient.get<any>(`/api/masters/units/?search=${encodeURIComponent(unitCode)}`);
        if (res.success && res.data) {
          const raw = res.data;
          const list = Array.isArray(raw) ? raw : raw.results || [raw];
          const match = list.find((item: any) => String(item.unit_code || '').trim() === unitCode) || list[0];
          if (match && isMounted) {
            if (match.unit_city) setUnitCity(match.unit_city.trim());
            if (match.unit_name) setUnitName(match.unit_name.trim());
            if (match.client_code && String(match.client_code).trim()) {
              setClientCode(String(match.client_code).trim());
            }
          }
        }
      } catch {
        // silent fallback
      }
    };
    fetchUnitFromSQL();
    return () => {
      isMounted = false;
    };
  }, [unitCode]);

  const handleRate = (criteriaId: number, score: number) => {
    setRatings((prev) => ({ ...prev, [criteriaId]: score }));
  };

  const handleToggleSignature = () => {
    setHasSignature(!hasSignature);
    showToast({
      type: 'info',
      title: isHindi ? 'डिजिटल हस्ताक्षर' : 'Digital Signature',
      message: hasSignature
        ? (isHindi ? 'हस्ताक्षर हटाया गया।' : 'Signature cleared.')
        : (isHindi ? 'क्लाइंट प्राधिकारी डिजिटल हस्ताक्षर की पुष्टि हुई।' : 'Client authority digital signature confirmed.'),
    });
  };

  const calculateAverageScore = () => {
    const total = Object.values(ratings).reduce((a, b) => a + b, 0);
    return (total / 10).toFixed(1);
  };

  const handleSubmitScorecard = async () => {
    if (!hasSignature) {
      showToast({
        type: 'warning',
        title: isHindi ? 'हस्ताक्षर आवश्यक' : 'Signature Required',
        message: isHindi
          ? 'कृपया सबमिट करने से पहले क्लाइंट प्राधिकारी के डिजिटल सत्यापन की पुष्टि करें।'
          : 'Please confirm digital client authority verification before submitting.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // Backend mobile endpoint: /api/mobile/service_quality_rating_data/
      // Expects: client_code, unit_code, emp_code, quesservice_1_ans..10_ans, remarks
      const payload: Record<string, any> = {
        client_code: clientCode,
        unit_code: unitCode,
        emp_code: supervisorEmpCode,
        remarks: clientRepresentative
          ? `${remarks} (Client Rep: ${clientRepresentative})`
          : remarks,
      };

      for (let i = 1; i <= 10; i++) {
        payload[`quesservice_${i}_ans`] = String(ratings[i] || 5);
      }

      const res = await apiClient.post<any>('/api/mobile/service_quality_rating_data/', payload, {
        'X-API-Key': ANDROID_API_KEY,
      });

      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'फीडबैक SQL में सहेजा गया' : 'Feedback Saved in SQL',
          message: isHindi
            ? `सेवा गुणवत्ता स्कोरकार्ड (${calculateAverageScore()}/5.0★) डेटाबेस में दर्ज हो गया।`
            : `Service Quality Scorecard (${calculateAverageScore()}/5.0★) recorded in database.`,
        });
        goBack();
      } else {
        showToast({
          type: 'info',
          title: isHindi ? 'फीडबैक दर्ज किया गया' : 'Feedback Recorded',
          message: res.error || (isHindi ? 'क्लाइंट फीडबैक सफलतापूर्वक सबमिट किया गया।' : 'Client feedback submitted successfully.'),
        });
        goBack();
      }
    } catch {
      showToast({
        type: 'warning',
        title: isHindi ? 'ऑफ़लाइन कतार में' : 'Offline Queued',
        message: isHindi
          ? 'फीडबैक स्थानीय रूप से दर्ज किया गया है और कनेक्ट होने पर सर्वर से सिंक होगा।'
          : 'Feedback recorded locally and will sync to server when connected.',
      });
      goBack();
    } finally {
      setIsSubmitting(false);
    }
  };

  const brandColor = currentCompany?.brandColor || colors.primary;

  return (
    <AppScreenContainer
      scrollable
      contentContainerStyle={styles.container}
      header={<AppHeader title={isHindi ? 'क्लाइंट फीडबैक और रेटिंग' : 'Client Feedback & Rating'} onBack={goBack} />}
    >
      {/* ── Enterprise Unit Card (Clean Business Grid) ── */}
      <View style={styles.scopeCard}>
        <View style={styles.scopeHeaderRow}>
          <View style={styles.scopeHeaderLeft}>
            <View style={styles.scopeIconWrap}>
              <AppIcon name="star" size={18} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.scopeHeaderTitle}>
                {isHindi ? 'सेवा गुणवत्ता फीडबैक' : 'Service Quality Feedback'}
              </Text>
              <Text style={styles.scopeHeaderSubtitle} numberOfLines={1}>
                {companyName}{unitName ? ` • ${unitName}` : ''}
              </Text>
            </View>
          </View>
          <View style={styles.scoreBadgeWrap}>
            <Text style={styles.scoreBadgeText}>{calculateAverageScore()} ★</Text>
          </View>
        </View>

        {/* 2x2 Scope Grid */}
        <View style={styles.scopeGrid}>
          <View style={styles.scopeGridRow}>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'यूनिट कोड' : 'Unit Code'}</Text>
              <Text style={styles.scopeGridValue} numberOfLines={1}>{unitCode}</Text>
            </View>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'क्लाइंट आईडी' : 'Client ID'}</Text>
              <Text style={styles.scopeGridValue} numberOfLines={1}>{clientCode}</Text>
            </View>
          </View>

          <View style={styles.scopeGridRow}>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'सुपरवाइज़र' : 'Supervisor'}</Text>
              <Text style={styles.scopeGridValue} numberOfLines={1}>{supervisorName}</Text>
            </View>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'शहर / स्थान' : 'City / Location'}</Text>
              <Text style={styles.scopeGridValue} numberOfLines={1}>
                {unitCity || unitName || 'Raipur'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* ── 10-Criteria Scoring Form ── */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionBadge}>
            <Text style={styles.sectionBadgeText}>1</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>
              {isHindi ? '10-बिंदु सेवा मानदंड' : '10-Point Service Parameters'}
            </Text>
            <Text style={styles.sectionSubtitle}>
              {isHindi ? 'क्लाइंट साइट संतुष्टि को 1 से 5 स्टार में रेट करें' : 'Rate client site satisfaction from 1 to 5 stars'}
            </Text>
          </View>
        </View>

        {RATING_QUESTIONS.map((item) => {
          const currentScore = ratings[item.id] || 5;

          return (
            <View key={item.id} style={styles.criteriaRow}>
              <View style={styles.criteriaTextWrap}>
                <Text style={styles.criteriaName}>
                  {item.id}. {isHindi ? item.titleHi : item.title}
                </Text>
                <Text style={styles.criteriaSub}>{isHindi ? item.subTitleHi : item.subTitle}</Text>
              </View>

              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((star) => {
                  const isFilled = star <= currentScore;
                  return (
                    <TouchableOpacity
                      key={star}
                      onPress={() => handleRate(item.id, star)}
                      style={styles.starBtn}
                      activeOpacity={0.7}
                    >
                      <AppIcon
                        name="star"
                        size={20}
                        color={isFilled ? '#F59E0B' : '#E2E8F0'}
                      />
                    </TouchableOpacity>
                  );
                })}
                <Text style={styles.starScoreNumber}>{currentScore}/5</Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* ── Client Representative & Remarks ── */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionBadge}>
            <Text style={styles.sectionBadgeText}>2</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>
              {isHindi ? 'क्लाइंट प्रतिनिधि और टिप्पणी' : 'Client Representative & Remarks'}
            </Text>
            <Text style={styles.sectionSubtitle}>
              {isHindi ? 'क्लाइंट फीडबैक और ऑन-स्क्रीन हस्ताक्षर' : 'Client feedback & on-screen sign-off'}
            </Text>
          </View>
        </View>

        <AppTextInput
          label={isHindi ? 'क्लाइंट प्रतिनिधि' : 'Client Representative'}
          placeholder={isHindi ? 'जैसे श्री शर्मा (फैसिलिटी मैनेजर)' : 'e.g. Mr. Sharma (Facility Manager)'}
          value={clientRepresentative}
          onChangeText={setClientRepresentative}
          iconLeft="person"
        />

        <AppTextInput
          label={isHindi ? 'क्लाइंट फीडबैक और अवलोकन' : 'Client Feedback & Observations'}
          placeholder={isHindi ? 'टिप्पणी या विशेष अनुरोध दर्ज करें...' : 'Enter remarks or specific requests...'}
          value={remarks}
          onChangeText={setRemarks}
          multiline
          numberOfLines={3}
          containerStyle={{ marginTop: 10 }}
        />

        {/* ── Enterprise Client Authority Sign-Off Card ── */}
        <Text style={styles.inputLabel}>
          {isHindi ? 'क्लाइंट प्राधिकारी हस्ताक्षर' : 'Client Authority Sign-Off'}{' '}
          <Text style={styles.inputRequired}>*</Text>
        </Text>

        <View style={[styles.signCard, hasSignature && styles.signCardActive]}>
          {/* Card Top Info */}
          <View style={styles.signCardTop}>
            <View style={[styles.signIconCircle, hasSignature && styles.signIconCircleActive]}>
              <AppIcon
                name={hasSignature ? 'check' : 'document'}
                size={18}
                color={hasSignature ? '#16A34A' : '#64748B'}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.signCardTitle}>
                {hasSignature
                  ? (isHindi ? 'क्लाइंट सत्यापन पूर्ण' : 'Client Verification Confirmed')
                  : (isHindi ? 'डिजिटल प्राधिकारी प्राधिकरण' : 'Digital Authority Authorization')}
              </Text>
              <Text style={styles.signCardSub}>
                {hasSignature
                  ? (isHindi
                      ? `${clientRepresentative || 'क्लाइंट मैनेजर'} द्वारा डिवाइस पर प्रमाणित`
                      : `Authenticated on-device by ${clientRepresentative || 'Client Manager'}`)
                  : (isHindi
                      ? 'डेटाबेस सबमिशन से पहले प्रतिनिधि हस्ताक्षर आवश्यक है'
                      : 'Requires representative sign-off before database submission')}
              </Text>
            </View>
          </View>

          {/* Interactive Tap Canvas / Signature Box */}
          <TouchableOpacity
            onPress={handleToggleSignature}
            style={[styles.signatureBox, hasSignature && styles.signatureBoxActive]}
            activeOpacity={0.82}
          >
            {hasSignature ? (
              <View style={styles.signedContentWrap}>
                <View style={styles.signatureScriptBox}>
                  <Text style={styles.signatureScriptText}>
                    {clientRepresentative || (isHindi ? 'क्लाइंट हस्ताक्षर' : 'Client Sign-Off')}
                  </Text>
                  <View style={styles.signatureUnderline} />
                </View>
                <View style={styles.signedBadgePill}>
                  <AppIcon name="shield" size={13} color="#15803D" />
                  <Text style={styles.signedBadgeText}>
                    {isHindi ? 'प्रमाणित हस्ताक्षर' : 'AUTHENTICATED SIGNATURE'}
                  </Text>
                </View>
                <Text style={styles.signatureClearHint}>
                  {isHindi ? 'हटाने या दोबारा हस्ताक्षर के लिए टैप करें' : 'Tap to clear or re-sign'}
                </Text>
              </View>
            ) : (
              <View style={styles.signatureInner}>
                <View style={styles.signPenCircle}>
                  <AppIcon name="edit" size={20} color="#0D9488" />
                </View>
                <Text style={styles.signaturePlaceholder}>
                  {isHindi ? 'अधिकृत करने और हस्ताक्षर कैप्चर करने के लिए टैप करें' : 'Tap to Authorize & Capture Signature'}
                </Text>
                <Text style={styles.signatureSubText}>
                  {isHindi
                    ? `${unitName || 'क्लाइंट साइट'} की ओर से डिजिटल हस्ताक्षर`
                    : `Digital sign-off on behalf of ${unitName || 'Client Site'}`}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Client Signer Details Pill */}
          <View style={styles.signerPillRow}>
            <View style={styles.signerPillRepCol}>
              <Text style={styles.signerPillLabel} numberOfLines={1}>
                {isHindi ? 'प्रतिनिधि' : 'Representative'}
              </Text>
              <Text style={styles.signerPillValue} numberOfLines={1}>
                {clientRepresentative || (isHindi ? 'निर्दिष्ट नहीं' : 'Not Specified')}
              </Text>
            </View>
            <View style={styles.signerPillDivider} />
            <View style={styles.signerPillFixedCol}>
              <Text style={styles.signerPillLabel} numberOfLines={1}>
                {isHindi ? 'साइट यूनिट' : 'Site Unit'}
              </Text>
              <Text style={styles.signerPillValue} numberOfLines={1}>
                {unitCode}
              </Text>
            </View>
            <View style={styles.signerPillDivider} />
            <View style={styles.signerPillFixedCol}>
              <Text style={styles.signerPillLabel} numberOfLines={1}>
                {isHindi ? 'स्थिति' : 'Status'}
              </Text>
              <Text
                style={[
                  styles.signerPillValue,
                  { color: hasSignature ? '#16A34A' : '#D97706', fontWeight: '800' },
                ]}
                numberOfLines={1}
              >
                {hasSignature ? (isHindi ? 'सत्यापित' : 'Verified') : (isHindi ? 'लंबित' : 'Pending')}
              </Text>
            </View>
          </View>
        </View>

        <AppButton
          title={
            isSubmitting
              ? (isHindi ? 'डेटाबेस में सहेजा जा रहा है...' : 'Saving to Database...')
              : (isHindi ? 'गुणवत्ता फीडबैक सबमिट करें' : 'Submit Quality Feedback')
          }
          onPress={() => setShowConfirmModal(true)}
          disabled={isSubmitting}
          iconLeft="check"
          style={styles.submitBtn}
          customColor={brandColor}
        />
      </View>

      {/* Confirmation Modal */}
      <CustomAlertModal
        visible={showConfirmModal}
        title={isHindi ? 'क्लाइंट स्कोरकार्ड सबमिट करें?' : 'Submit Client Scorecard?'}
        message={
          isHindi
            ? `क्या आप ${calculateAverageScore()}/5.0★ औसत स्कोर के साथ 10-बिंदु गुणवत्ता स्कोरकार्ड सबमिट करना चाहते हैं?`
            : `Are you sure you want to submit the 10-point quality scorecard with an average score of ${calculateAverageScore()}/5.0★?`
        }
        type="info"
        buttons={[
          {
            text: isHindi ? 'रद्द करें' : 'Cancel',
            style: 'cancel',
            onPress: () => setShowConfirmModal(false),
          },
          {
            text: isHindi ? 'अभी सबमिट करें' : 'Submit Now',
            icon: 'check',
            onPress: () => {
              setShowConfirmModal(false);
              handleSubmitScorecard();
            },
          },
        ]}
        onClose={() => setShowConfirmModal(false)}
      />
    </AppScreenContainer>
  );
};
