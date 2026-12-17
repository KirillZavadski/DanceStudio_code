import axios from 'axios';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, Linking, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function App() {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState(null);

  const [currentScreen, setCurrentScreen] = useState('groups');
  const [currentGroup, setCurrentGroup] = useState(null);

  // --- СОСТОЯНИЯ ---
  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newAgeGroup, setNewAgeGroup] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentAge, setStudentAge] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [teacherGroups, setTeacherGroups] = useState([]);
  const [attendance, setAttendance] = useState({});
  // Активный режим штампа: null (цикл по клику) | 'present' | 'absent' | 'sick'
  const [stampStatus, setStampStatus] = useState(null);
  const [scheduleList, setScheduleList] = useState([]);

  // МОДАЛКИ
  const [isTrainingModalVisible, setIsTrainingModalVisible] = useState(false);
  const [isStudentModalVisible, setIsStudentModalVisible] = useState(false);

  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [newRoom, setNewRoom] = useState('');
  const [newNote, setNewNote] = useState('');
  const [repeatType, setRepeatType] = useState('once');
  const [selectedWeekday, setSelectedWeekday] = useState(null);

  const [studentNote, setStudentNote] = useState('');
  const [selectedTraining, setSelectedTraining] = useState(null);

  // ОТЧЕТ
  const [isReportVisible, setIsReportVisible] = useState(false);
  const [reportData, setReportData] = useState(null);

  // ЛИЧНЫЙ ОТЧЕТ УЧЕНИКА
  const [isStudentReportVisible, setIsStudentReportVisible] = useState(false);
  const [studentReportData, setStudentReportData] = useState(null);

  // МЕДИА
  const [mediaList, setMediaList] = useState([]);
  const [isMediaModalVisible, setIsMediaModalVisible] = useState(false);
  const [isMediaListVisible, setIsMediaListVisible] = useState(false);
  const [newMediaTitle, setNewMediaTitle] = useState('');
  const [newMediaUrl, setNewMediaUrl] = useState('');

  // Всегда ходим на сервер Railway (в том числе из Expo Go)
  const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://dancestudiocode-production.up.railway.app';

  // --- ДАТЫ ---
  const getDaysArray = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysCount = new Date(year, month + 1, 0).getDate();
    const days = [];
    const weekdays = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const offset = firstDayIndex === 0 ? 6 : firstDayIndex - 1;
    for (let i = 0; i < offset; i++) {
      days.push({ day: null, weekday: '' });
    }
    for (let i = 1; i <= daysCount; i++) {
      const date = new Date(year, month, i);
      days.push({ day: i, weekday: weekdays[date.getDay()] });
    }
    return days;
  };
  const daysInMonth = getDaysArray();
  const weekDaysHeader = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const plainDays = Array.from(
    { length: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() },
    (_, i) => i + 1
  );
  const monthNames = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
  ];
  const currentMonthYear = `${monthNames[new Date().getMonth()]} ${new Date().getFullYear()}`;

  // --- АВТОРИЗАЦИЯ ---
  const handleLogin = async () => {
    if (!login.trim() || !password) {
      Alert.alert('Ошибка', 'Введите логин и пароль');
      return;
    }

    try {
      const response = await axios.post(`${API_URL}/login`, {
        login: login.trim(),
        password,
      });

      const loggedUser = response.data?.user;
      if (!loggedUser || !loggedUser.role) {
        Alert.alert('Ошибка', 'Некорректный ответ сервера при входе');
        return;
      }

      await loginSuccess(loggedUser);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        Alert.alert('Ошибка', 'Неверный логин или пароль');
      } else {
        console.log('Login error:', error);
        Alert.alert('Ошибка', error?.message || 'Не удалось выполнить вход');
      }
    }
  };

  const loginSuccess = async (loggedUser) => {
    setUser(loggedUser);
    setScheduleList([]);
    setMediaList([]);
    setStudentNote('');

    if (loggedUser.role === 'admin') {
      fetchGroups();
      setCurrentScreen('admin_main');
      return;
    }

    if (loggedUser.role === 'teacher') {
      fetchTeacherGroups(loggedUser.id);
      setCurrentScreen('teacher_groups');
      return;
    }

    if (loggedUser.role === 'student') {
      setCurrentGroup({ id: 0, name: 'Загрузка группы...' });
      setCurrentScreen('student_schedule');

      try {
        const res = await axios.get(`${API_URL}/groups/student/${loggedUser.id}`);
        const group = res.data?.group;
        if (group && group.id) {
          setCurrentGroup(group);
          fetchMedia(group.id);
          fetchMonthSchedule(group.id);
        } else {
          setCurrentGroup({ id: 0, name: 'Группа не найдена' });
        }
      } catch (e) {
        console.log('Student group load error:', e);
        setCurrentGroup({ id: 0, name: 'Ошибка загрузки' });
      }
    }
  };

  const handleLogout = () => {
    setUser(null);
    setCurrentGroup(null);
    setScheduleList([]);
    setMediaList([]);
    setStudentNote('');
    setStudentReportData(null);
    setIsStudentReportVisible(false);
    setIsMediaListVisible(false);
    setStampStatus(null);
  };

  // ================= ФУНКЦИИ =================
  const fetchGroups = async () => {
    try {
      const res = await axios.get(`${API_URL}/groups`);
      setGroups(res.data?.groups || []);
    } catch (e) {
      console.log(e);
    }
  };

  const fetchStudents = async (groupId) => {
    try {
      const res = await axios.get(`${API_URL}/students`);
      setStudents((res.data?.students || []).filter(s => s.group_id === groupId));
    } catch (e) {
      console.log(e);
    }
  };

  const fetchTeacherGroups = async (teacherId) => {
    try {
      const res = await axios.get(`${API_URL}/groups/teacher/${teacherId}`);
      setTeacherGroups(res.data?.groups || []);
    } catch (e) {
      console.log(e);
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName) return Alert.alert('Ошибка', 'Введите название!');
    try {
      const res = await axios.post(`${API_URL}/groups`, {
        name: newGroupName,
        teacher_name: newTeacherName,
        age_group: newAgeGroup,
      });
      Alert.alert('Успех', res.data.message);
      setNewGroupName('');
      setNewTeacherName('');
      setNewAgeGroup('');
      fetchGroups();
    } catch (error) {
      Alert.alert('Ошибка', 'Сбой сервера');
    }
  };

  const handleDeleteGroup = async (id, name) => {
    Alert.alert('Удаление', `Удалить "${name}"?`, [
      { text: 'Отмена' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          await axios.delete(`${API_URL}/groups/${id}`);
          fetchGroups();
        },
      },
    ]);
  };

  const openGroupAdmin = (group) => {
    setStampStatus(null);
    setCurrentGroup(group);
    fetchStudents(group.id);
    fetchMonthAttendance(group.id);
    fetchMonthSchedule(group.id);
    fetchMedia(group.id);
    setCurrentScreen('teacher_journal');
  };

  const handleCreateStudent = async () => {
    if (!studentName || !studentAge) return Alert.alert('Ошибка', 'Заполните поля!');
    try {
      const res = await axios.post(`${API_URL}/students`, {
        full_name: studentName,
        age: studentAge,
        group_id: currentGroup.id,
      });
      Alert.alert('Успех', res.data.message);
      setStudentName('');
      setStudentAge('');
      fetchStudents(currentGroup.id);
      setIsStudentModalVisible(false);
    } catch (error) {
      Alert.alert('Ошибка');
    }
  };

  const handleDeleteStudent = async (id) => {
    Alert.alert('Удаление', 'Удалить?', [
      { text: 'Нет' },
      {
        text: 'Да',
        style: 'destructive',
        onPress: async () => {
          await axios.delete(`${API_URL}/students/${id}`);
          fetchStudents(currentGroup.id);
        },
      },
    ]);
  };

  const openGroupTeacher = async (group) => {
    setStampStatus(null);
    setCurrentGroup(group);
    fetchStudents(group.id);
    fetchMonthAttendance(group.id);
    fetchMonthSchedule(group.id);
    fetchMedia(group.id);
    setCurrentScreen('teacher_journal');
  };

  const fetchMonthAttendance = async (groupId) => {
    try {
      const res = await axios.get(`${API_URL}/attendance/month/${groupId}`);
      const attMap = {};
      (res.data?.attendance || []).forEach(item => {
        const day = new Date(item.date).getDate();
        attMap[`${item.student_id}-${day}`] = item.status;
      });
      setAttendance(attMap);
    } catch (error) {
      console.log(error);
    }
  };

  const fetchMonthSchedule = async (groupId) => {
    try {
      const res = await axios.get(`${API_URL}/schedule/month/${groupId}`);
      setScheduleList(res.data?.schedule || []);
    } catch (error) {
      console.log(error);
    }
  };

  const toggleStampStatus = (status) => {
    setStampStatus(prev => (prev === status ? null : status));
  };

  const handleMark = async (studentId, day, status) => {
    const month = new Date().getMonth() + 1;
    const dateStr = `${new Date().getFullYear()}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;

    let newStatus = 'present';
    if (stampStatus) {
      newStatus = status === stampStatus ? null : stampStatus;
    } else {
      if (status === 'present') newStatus = 'absent';
      else if (status === 'absent') newStatus = 'sick';
      else if (status === 'sick') newStatus = null;
    }

    try {
      await axios.post(`${API_URL}/attendance/`, { student_id: studentId, date_str: dateStr, status: newStatus });
      fetchMonthAttendance(currentGroup.id);
    } catch (error) {
      Alert.alert('Ошибка', 'Не удалось сохранить');
    }
  };

  const saveTraining = async () => {
    if (!newDate || !newTime) return Alert.alert('Ошибка', 'Введите дату и время!');
    const month = new Date().getMonth() + 1;
    let dateStr = `${new Date().getFullYear()}-${month.toString().padStart(2, '0')}-01`;
    if (repeatType === 'once') {
      dateStr = `${new Date().getFullYear()}-${month.toString().padStart(2, '0')}-${newDate.padStart(2, '0')}`;
    }

    try {
      const res = await axios.post(`${API_URL}/schedule/`, {
        group_id: currentGroup.id,
        date_str: dateStr,
        time_start: newTime,
        room: newRoom,
        note: newNote,
        repeat_type: repeatType,
        weekday: repeatType !== 'once' ? selectedWeekday : null,
      });
      Alert.alert('Успех', res.data.message);
      setIsTrainingModalVisible(false);
      setNewDate('');
      setNewTime('');
      setNewRoom('');
      setNewNote('');
      setRepeatType('once');
      setSelectedWeekday(null);
      fetchMonthSchedule(currentGroup.id);
    } catch (error) {
      Alert.alert('Ошибка', 'Не удалось добавить');
    }
  };

  const deleteTraining = async (scheduleId) => {
    try {
      await axios.delete(`${API_URL}/schedule/${scheduleId}`);
      setSelectedTraining(null);
      fetchMonthSchedule(currentGroup.id);
      Alert.alert('Успех', 'Тренировка удалена');
    } catch (error) {
      Alert.alert('Ошибка', 'Не удалось удалить');
    }
  };

  const openStudentNote = (day) => {
    const training = scheduleList.find(t => new Date(t.date).getDate() === day);
    if (training) {
      setStudentNote(`Тренировка в ${training.time_start}\nМесто: ${training.room}\nЗаметка: ${training.note}`);
    } else {
      setStudentNote(`На ${day} число тренировок нет.`);
    }
  };

  // --- ОТЧЕТ ---
  const generateReport = async () => {
    try {
      const res = await axios.get(`${API_URL}/report/${currentGroup.id}`);
      setReportData(res.data);
      setIsReportVisible(true);
    } catch (error) {
      Alert.alert('Ошибка', 'Не удалось сформировать отчет');
    }
  };

  // --- ЛИЧНЫЙ ОТЧЕТ УЧЕНИКА (ранее функция отсутствовала!) ---
  const generateStudentReport = async () => {
    if (!user?.id) return;
    try {
      const res = await axios.get(`${API_URL}/report/student/${user.id}`);
      setStudentReportData(res.data);
      setIsStudentReportVisible(true);
    } catch (error) {
      console.log('Student report error:', error);
      Alert.alert('Ошибка', 'Не удалось загрузить статистику пропусков');
    }
  };

  const handleDownloadPDF = async () => {
    if (!reportData) return;

    const html = `
      <html>
        <body style="font-family: Arial; padding: 20px;">
          <h1>Отчет по посещаемости</h1>
          <p><b>Группа:</b> ${reportData.group_name}</p>
          <p><b>Тренер:</b> ${reportData.teacher_name}</p>
          <p><b>Прошло тренировок:</b> ${reportData.past_trainings}</p>
          <p><b>Всего учеников:</b> ${reportData.total_students}</p>
          <h2>Список пропусков:</h2>
          <table border="1" cellpadding="8" style="border-collapse: collapse; width: 100%;">
            <tr>
              <th>Ученик</th>
              <th>Прогулы</th>
              <th>Болезни</th>
              <th>Всего</th>
            </tr>
            ${reportData.skippers.map(sk => `
              <tr>
                <td>${sk.full_name}</td>
                <td>${sk.absent}</td>
                <td>${sk.sick}</td>
                <td>${sk.total_skips}</td>
              </tr>
            `).join('')}
          </table>
        </body>
      </html>
    `;

    try {
      const { base64 } = await Print.printToFileAsync({ html, base64: true });
      const fileName = `Report_${Date.now()}.pdf`;
      const fileUri = `${FileSystem.documentDirectory}${fileName}`;

      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: 'Сохранить отчет',
        });
      } else {
        Alert.alert('Ошибка', 'Функция сохранения недоступна');
      }
      setIsReportVisible(false);
    } catch (error) {
      Alert.alert('Ошибка создания PDF', error?.message || 'Неизвестная ошибка');
    }
  };

  // --- МЕДИА ---
  const fetchMedia = async (groupId) => {
    try {
      const res = await axios.get(`${API_URL}/media/${groupId}`);
      setMediaList(res.data?.media || []);
    } catch (error) {
      console.log(error);
    }
  };

  const saveMedia = async () => {
    if (!newMediaTitle || !newMediaUrl) return Alert.alert('Ошибка', 'Заполните название и ссылку!');
    try {
      await axios.post(`${API_URL}/media/`, { group_id: currentGroup.id, title: newMediaTitle, url: newMediaUrl });
      Alert.alert('Успех', 'Ссылка добавлена!');
      setNewMediaTitle('');
      setNewMediaUrl('');
      setIsMediaModalVisible(false);
      fetchMedia(currentGroup.id);
    } catch (error) {
      Alert.alert('Ошибка', 'Не удалось добавить');
    }
  };

  const deleteMedia = async (mediaId) => {
    Alert.alert('Удаление', 'Удалить эту ссылку?', [
      { text: 'Отмена' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          await axios.delete(`${API_URL}/media/${mediaId}`);
          fetchMedia(currentGroup.id);
        },
      },
    ]);
  };

  const openMediaLink = (url) => {
    Linking.openURL(url).catch(() => Alert.alert('Ошибка', 'Не удалось открыть ссылку'));
  };

  // ================= ЭКРАНЫ =================
  if (!user) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Dance Studio</Text>
        <TextInput
          style={styles.input}
          placeholder="Логин"
          value={login}
          onChangeText={setLogin}
          autoCapitalize="none"
        />
        <TextInput
          style={styles.input}
          placeholder="Пароль"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <TouchableOpacity style={styles.buttonBlack} onPress={handleLogin}>
          <Text style={styles.buttonTextWhite}>ВОЙТИ</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // --- ЭКРАН ЖУРНАЛА (Общий для Админа и Тренера) ---
  if (currentScreen === 'teacher_journal') {
    const stampOptions = [
      { key: 'present', label: 'Был (Б)', activeBg: '#34C759', textColor: '#34C759' },
      { key: 'absent', label: 'Не был (Н)', activeBg: '#FF3B30', textColor: '#FF3B30' },
      { key: 'sick', label: 'Заболел (З)', activeBg: '#FF9500', textColor: '#FF9500' },
    ];

    return (
      <View style={{ flex: 1, paddingTop: 40, backgroundColor: '#fff' }}>
        <View style={{ paddingHorizontal: 15, marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
            <TouchableOpacity
              onPress={() => {
                setStampStatus(null);
                setCurrentScreen(user.role === 'admin' ? 'admin_main' : 'teacher_groups');
              }}
            >
              <Text style={styles.backBtnText}>{'< Назад'}</Text>
            </TouchableOpacity>
            <Text style={[styles.groupTitle, { marginLeft: 10, flexShrink: 1 }]} numberOfLines={1}>
              {currentGroup?.name}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <TouchableOpacity
              style={{ backgroundColor: '#5856D6', padding: 8, borderRadius: 8, flex: 1, marginRight: 5, marginBottom: 5, alignItems: 'center' }}
              onPress={() => setIsStudentModalVisible(true)}
            >
              <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 12 }}>+ Ученик</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ backgroundColor: '#FF9500', padding: 8, borderRadius: 8, flex: 1, marginRight: 5, marginBottom: 5, alignItems: 'center' }}
              onPress={() => setIsMediaModalVisible(true)}
            >
              <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 12 }}>Медиа</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ backgroundColor: '#34C759', padding: 8, borderRadius: 8, flex: 1, marginRight: 5, marginBottom: 5, alignItems: 'center' }}
              onPress={generateReport}
            >
              <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 12 }}>Отчет</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ backgroundColor: '#007AFF', padding: 8, borderRadius: 8, flex: 1, marginBottom: 5, alignItems: 'center' }}
              onPress={() => setIsTrainingModalVisible(true)}
            >
              <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 12 }}>+ Трен</Text>
            </TouchableOpacity>
          </View>

          <View style={{ marginTop: 4, marginBottom: 6, padding: 8, borderRadius: 8, backgroundColor: '#f5f5f7' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#333' }}>
                {stampStatus ? 'Режим штампа: клик ставит выбранное' : 'Режим по кругу: клик листает Б → Н → З → -'}
              </Text>
              {stampStatus && (
                <TouchableOpacity onPress={() => setStampStatus(null)}>
                  <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#007AFF' }}>Сбросить</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {stampOptions.map(opt => {
                const isSelected = stampStatus === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => toggleStampStatus(opt.key)}
                    style={{
                      flex: 1,
                      marginHorizontal: 3,
                      paddingVertical: 7,
                      paddingHorizontal: 4,
                      borderRadius: 6,
                      borderWidth: 1.5,
                      borderColor: isSelected ? opt.activeBg : '#d0d0d5',
                      backgroundColor: isSelected ? opt.activeBg : '#fff',
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: 'bold', color: isSelected ? '#fff' : opt.textColor }} numberOfLines={1}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        <Text style={{ textAlign: 'center', marginBottom: 10, fontWeight: 'bold' }}>{currentMonthYear}</Text>

        <ScrollView horizontal={true} bounces={false}>
          <View>
            <View style={{ flexDirection: 'row', borderBottomWidth: 2, borderColor: '#000', paddingBottom: 5 }}>
              <View style={{ width: 140, justifyContent: 'center', paddingLeft: 10 }}>
                <Text style={{ fontWeight: 'bold' }}>Ученик</Text>
              </View>
              {plainDays.map(day => {
                const training = scheduleList.find(t => new Date(t.date).getDate() === day);
                return (
                  <TouchableOpacity
                    key={day}
                    style={{
                      width: 35,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: training ? 2 : 0,
                      borderColor: 'blue',
                      borderRadius: 4,
                      marginHorizontal: 1,
                    }}
                    onPress={() => {
                      if (training) setSelectedTraining(training);
                    }}
                  >
                    <Text style={{ fontWeight: 'bold', fontSize: 12, color: training ? 'blue' : 'black' }}>{day}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {students.map((item, index) => (
              <View key={item.id} style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: '#eee', paddingVertical: 8 }}>
                <View style={{ width: 140, justifyContent: 'center', paddingLeft: 10 }}>
                  <Text style={{ fontSize: 14 }}>{index + 1}. {item.full_name}</Text>
                </View>
                {plainDays.map(day => {
                  const status = attendance[`${item.id}-${day}`];
                  return (
                    <TouchableOpacity
                      key={day}
                      style={{ width: 35, height: 35, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#eee', marginHorizontal: 1 }}
                      onPress={() => handleMark(item.id, day, status)}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: 'bold',
                          color: status === 'present' ? '#34C759' : status === 'absent' ? '#FF3B30' : status === 'sick' ? '#FF9500' : '#ccc',
                        }}
                      >
                        {status === 'present' ? 'Б' : status === 'absent' ? 'Н' : status === 'sick' ? 'З' : '-'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>

        {/* МОДАЛКА ДОБАВЛЕНИЯ УЧЕНИКА */}
        <Modal visible={isStudentModalVisible} transparent={true} animationType="fade">
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)', padding: 20 }}>
            <View style={{ backgroundColor: 'white', padding: 20, borderRadius: 10 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10 }}>Добавить ученика</Text>
              <TextInput style={styles.input} placeholder="ФИО ученика" value={studentName} onChangeText={setStudentName} />
              <TextInput style={styles.input} placeholder="Возраст" value={studentAge} onChangeText={setStudentAge} keyboardType="numeric" />
              <TouchableOpacity style={styles.buttonBlack} onPress={handleCreateStudent}>
                <Text style={styles.buttonTextWhite}>Добавить</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setIsStudentModalVisible(false)} style={{ marginTop: 10 }}>
                <Text style={{ textAlign: 'center', color: 'red', fontWeight: 'bold' }}>Отмена</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* МОДАЛКА ОТЧЕТА */}
        <Modal visible={isReportVisible} transparent={true} animationType="slide">
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)', padding: 20 }}>
            <View style={{ backgroundColor: 'white', padding: 20, borderRadius: 10, maxHeight: '80%' }}>
              <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 15, textAlign: 'center' }}>Отчет по посещаемости</Text>
              {reportData && (
                <>
                  <Text style={{ fontSize: 16, marginBottom: 5 }}>Группа: <Text style={{ fontWeight: 'bold' }}>{reportData.group_name}</Text></Text>
                  <Text style={{ fontSize: 16, marginBottom: 10 }}>Тренер: <Text style={{ fontWeight: 'bold' }}>{reportData.teacher_name}</Text></Text>
                  <Text style={{ fontSize: 16, marginBottom: 10 }}>Прошло тренировок: <Text style={{ fontWeight: 'bold' }}>{reportData.past_trainings}</Text></Text>
                  <Text style={{ fontSize: 16, marginBottom: 15 }}>Всего учеников: <Text style={{ fontWeight: 'bold' }}>{reportData.total_students}</Text></Text>
                  <Text style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 5 }}>Список пропусков:</Text>
                  <ScrollView style={{ marginBottom: 20 }}>
                    {reportData.skippers.length === 0 ? (
                      <Text style={{ color: '#888' }}>Пропусков нет! Все молодцы.</Text>
                    ) : (
                      reportData.skippers.map((sk, idx) => (
                        <View key={idx} style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: '#eee', paddingVertical: 8 }}>
                          <Text style={{ flex: 1, flexWrap: 'wrap', marginRight: 10 }}>{sk.full_name}</Text>
                          <Text style={{ color: 'red', fontWeight: 'bold', flex: 1, textAlign: 'right', flexWrap: 'wrap' }}>
                            {sk.total_skips} (Прогулы: {sk.absent}, Болезни: {sk.sick})
                          </Text>
                        </View>
                      ))
                    )}
                  </ScrollView>
                </>
              )}
              <TouchableOpacity style={styles.buttonBlack} onPress={handleDownloadPDF}>
                <Text style={styles.buttonTextWhite}>Скачать PDF</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setIsReportVisible(false)} style={{ marginTop: 10 }}>
                <Text style={{ textAlign: 'center', color: 'red', fontWeight: 'bold' }}>Закрыть</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* МОДАЛКА МЕДИА */}
        <Modal visible={isMediaModalVisible} transparent={true} animationType="fade">
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)', padding: 20 }}>
            <View style={{ backgroundColor: 'white', padding: 20, borderRadius: 10 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10 }}>Добавить ссылку на материал</Text>
              <TextInput style={styles.input} placeholder="Название (например, Видео-урок 1)" value={newMediaTitle} onChangeText={setNewMediaTitle} />
              <TextInput style={styles.input} placeholder="Ссылка (https://...)" value={newMediaUrl} onChangeText={setNewMediaUrl} />
              <TouchableOpacity style={styles.buttonBlack} onPress={saveMedia}>
                <Text style={styles.buttonTextWhite}>Сохранить</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setIsMediaModalVisible(false)} style={{ marginTop: 10 }}>
                <Text style={{ textAlign: 'center', color: 'red', fontWeight: 'bold' }}>Отмена</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* МОДАЛКА УДАЛЕНИЯ ТРЕНИРОВКИ */}
        <Modal visible={!!selectedTraining} transparent={true} animationType="fade">
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)', padding: 20 }}>
            <View style={{ backgroundColor: 'white', padding: 20, borderRadius: 10 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10 }}>Удалить тренировку?</Text>
              <TouchableOpacity
                style={{ backgroundColor: '#FF3B30', padding: 15, borderRadius: 8, alignItems: 'center', marginBottom: 10 }}
                onPress={() => deleteTraining(selectedTraining.id)}
              >
                <Text style={{ color: 'white', fontWeight: 'bold' }}>Да, удалить</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedTraining(null)}>
                <Text style={{ textAlign: 'center', color: 'blue', fontWeight: 'bold' }}>Отмена</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* МОДАЛКА СОЗДАНИЯ ТРЕНИРОВКИ */}
        <Modal visible={isTrainingModalVisible} transparent={true} animationType="slide">
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)', padding: 20 }}>
            <View style={{ backgroundColor: 'white', padding: 20, borderRadius: 10 }}>
              <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 15 }}>Новая тренировка</Text>
              <Text style={{ fontWeight: 'bold', marginBottom: 5 }}>Повторение:</Text>
              <View style={{ flexDirection: 'row', marginBottom: 15, justifyContent: 'space-between' }}>
                {['once', 'month', 'year'].map((type) => (
                  <TouchableOpacity
                    key={type}
                    style={{
                      padding: 10,
                      borderWidth: 1,
                      borderRadius: 8,
                      borderColor: repeatType === type ? 'blue' : '#ccc',
                      backgroundColor: repeatType === type ? '#e0f0ff' : 'white',
                      flex: 1,
                      marginHorizontal: 2,
                      alignItems: 'center',
                    }}
                    onPress={() => setRepeatType(type)}
                  >
                    <Text style={{ fontSize: 12, color: repeatType === type ? 'blue' : 'black' }}>
                      {type === 'once' ? 'Один раз' : type === 'month' ? 'Месяц' : 'Год'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {repeatType === 'once' ? (
                <TextInput style={styles.input} placeholder="Дата (день, например 15)" value={newDate} onChangeText={setNewDate} keyboardType="numeric" />
              ) : (
                <>
                  <Text style={{ fontWeight: 'bold', marginBottom: 5 }}>Выберите день недели:</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
                    {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((dayName, index) => (
                      <TouchableOpacity
                        key={index}
                        style={{
                          padding: 8,
                          borderWidth: 1,
                          borderRadius: 8,
                          marginRight: 5,
                          marginBottom: 5,
                          borderColor: selectedWeekday === index ? 'blue' : '#ccc',
                          backgroundColor: selectedWeekday === index ? '#e0f0ff' : 'white',
                        }}
                        onPress={() => setSelectedWeekday(index)}
                      >
                        <Text style={{ color: selectedWeekday === index ? 'blue' : 'black' }}>{dayName}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}
              <TextInput style={styles.input} placeholder="Время (18:00)" value={newTime} onChangeText={setNewTime} />
              <TextInput style={styles.input} placeholder="Место (Зал)" value={newRoom} onChangeText={setNewRoom} />
              <TextInput style={styles.input} placeholder="Заметка" value={newNote} onChangeText={setNewNote} />
              <TouchableOpacity style={styles.buttonBlack} onPress={saveTraining}>
                <Text style={styles.buttonTextWhite}>Сохранить</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setIsTrainingModalVisible(false)}>
                <Text style={{ textAlign: 'center', color: 'red', marginTop: 10 }}>Отмена</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  // --- ГЛАВНЫЙ ЭКРАН АДМИНА ---
  if (user.role === 'admin') {
    return (
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <Text style={styles.title}>Админ-панель</Text>
        <TextInput style={styles.input} placeholder="Название группы" value={newGroupName} onChangeText={setNewGroupName} />
        <TextInput style={styles.input} placeholder="ФИО тренера" value={newTeacherName} onChangeText={setNewTeacherName} />
        <TextInput style={styles.input} placeholder="Возраст (5-10)" value={newAgeGroup} onChangeText={setNewAgeGroup} keyboardType="numeric" />
        <TouchableOpacity style={styles.buttonBlack} onPress={handleCreateGroup}>
          <Text style={styles.buttonTextWhite}>Создать группу</Text>
        </TouchableOpacity>
        <TextInput style={styles.searchInput} placeholder="Поиск по названию..." value={searchQuery} onChangeText={setSearchQuery} />
        {groups.filter(g => g.name.toLowerCase().includes(searchQuery.toLowerCase())).map((item) => (
          <TouchableOpacity key={item.id} style={styles.groupItem} onPress={() => openGroupAdmin(item)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.groupName}>{item.name}</Text>
              <Text style={styles.groupDetails}>Тренер: {item.teacher_name}</Text>
            </View>
            <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDeleteGroup(item.id, item.name)}>
              <Text style={{ color: 'white' }}>X</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.buttonOutline} onPress={handleLogout}>
          <Text style={styles.buttonTextBlack}>Выйти</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // --- ГЛАВНЫЙ ЭКРАН ТРЕНЕРА ---
  if (user.role === 'teacher') {
    return (
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <Text style={styles.title}>Мои группы</Text>
        {teacherGroups.map((item) => (
          <TouchableOpacity key={item.id} style={styles.groupItem} onPress={() => openGroupTeacher(item)}>
            <Text style={styles.groupName}>{item.name}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.buttonOutline} onPress={handleLogout}>
          <Text style={styles.buttonTextBlack}>Выйти</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // --- ЭКРАН УЧЕНИКА ---
  if (user.role === 'student') {
    return (
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <Text style={styles.title}>Расписание</Text>
        <Text style={styles.subtitle}>{currentGroup ? currentGroup.name : 'Группа не найдена'}</Text>
        <Text style={{ textAlign: 'center', marginBottom: 10, fontWeight: 'bold', fontSize: 18 }}>{currentMonthYear}</Text>

        <TouchableOpacity
          style={{ backgroundColor: '#FF9500', padding: 10, borderRadius: 8, marginBottom: 10, alignItems: 'center' }}
          onPress={() => setIsMediaListVisible(true)}
        >
          <Text style={{ color: 'white', fontWeight: 'bold' }}>Посмотреть материалы группы</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={{ backgroundColor: '#5856D6', padding: 10, borderRadius: 8, marginBottom: 15, alignItems: 'center' }}
          onPress={generateStudentReport}
        >
          <Text style={{ color: 'white', fontWeight: 'bold' }}>Моя статистика пропусков</Text>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginBottom: 10, borderBottomWidth: 1, borderColor: '#ccc', paddingBottom: 5 }}>
          {weekDaysHeader.map((day, index) => (
            <Text key={index} style={{ fontWeight: 'bold', width: 40, textAlign: 'center', color: '#555' }}>{day}</Text>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start' }}>
          {daysInMonth.map((item, index) => {
            if (item.day === null) return <View key={`empty-${index}`} style={{ width: '14.28%', height: 50, padding: 2 }} />;
            const hasTraining = scheduleList.some(t => new Date(t.date).getDate() === item.day);
            return (
              <TouchableOpacity key={item.day} style={{ width: '14.28%', height: 50, padding: 2 }} onPress={() => openStudentNote(item.day)}>
                <View
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    alignItems: 'center',
                    borderRadius: 8,
                    backgroundColor: hasTraining ? '#e0f0ff' : '#f9f9f9',
                    borderWidth: hasTraining ? 2 : 0,
                    borderColor: 'blue',
                  }}
                >
                  <Text style={{ fontWeight: 'bold', fontSize: 14, color: hasTraining ? 'blue' : 'black' }}>{item.day}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {studentNote ? (
          <View style={{ marginTop: 20, padding: 15, backgroundColor: '#e0f7fa', borderRadius: 10, borderWidth: 1, borderColor: '#b2ebf2' }}>
            <Text style={{ fontSize: 16 }}>{studentNote}</Text>
            <TouchableOpacity onPress={() => setStudentNote('')}>
              <Text style={{ color: 'blue', marginTop: 10, textAlign: 'center' }}>Закрыть</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <Modal visible={isMediaListVisible} transparent={true} animationType="slide">
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)', padding: 20 }}>
            <View style={{ backgroundColor: 'white', padding: 20, borderRadius: 10, maxHeight: '80%' }}>
              <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 15, textAlign: 'center' }}>Материалы группы</Text>
              <ScrollView style={{ marginBottom: 20 }}>
                {mediaList.length === 0 ? (
                  <Text style={{ color: '#888' }}>Пока нет добавленных материалов.</Text>
                ) : (
                  mediaList.map((media, idx) => (
                    <TouchableOpacity key={idx} style={{ borderBottomWidth: 1, borderColor: '#eee', paddingVertical: 12 }} onPress={() => openMediaLink(media.url)}>
                      <Text style={{ color: 'blue', fontSize: 16, textDecorationLine: 'underline' }}>{media.title}</Text>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
              <TouchableOpacity onPress={() => setIsMediaListVisible(false)} style={{ marginTop: 10 }}>
                <Text style={{ textAlign: 'center', color: 'red', fontWeight: 'bold' }}>Закрыть</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <Modal visible={isStudentReportVisible} transparent={true} animationType="fade">
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)', padding: 20 }}>
            <View style={{ backgroundColor: 'white', padding: 20, borderRadius: 10 }}>
              <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 15, textAlign: 'center' }}>Моя статистика</Text>
              {studentReportData && (
                <>
                  <Text style={{ fontSize: 18, marginBottom: 10, textAlign: 'center' }}>{studentReportData.full_name}</Text>
                  <Text style={{ fontSize: 16, marginBottom: 5 }}>Всего пропусков: <Text style={{ fontWeight: 'bold', color: 'red' }}>{studentReportData.total_skips}</Text></Text>
                  <Text style={{ fontSize: 16, marginBottom: 5 }}>Из них по болезни: <Text style={{ fontWeight: 'bold' }}>{studentReportData.sick}</Text></Text>
                  <Text style={{ fontSize: 16, marginBottom: 15 }}>Из них прогулы: <Text style={{ fontWeight: 'bold' }}>{studentReportData.absent}</Text></Text>
                </>
              )}
              <TouchableOpacity style={styles.buttonBlack} onPress={() => setIsStudentReportVisible(false)}>
                <Text style={styles.buttonTextWhite}>Закрыть</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <TouchableOpacity style={styles.buttonOutline} onPress={handleLogout}>
          <Text style={styles.buttonTextBlack}>Выйти</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <Text>Неизвестная роль</Text>
      <TouchableOpacity style={styles.buttonOutline} onPress={handleLogout}>
        <Text>Выйти</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#FFFFFF' },
  scrollContainer: { padding: 20, paddingTop: 50, backgroundColor: '#FFFFFF', flexGrow: 1 },
  title: { fontSize: 32, fontWeight: '900', marginBottom: 20, textAlign: 'center', color: '#000000' },
  subtitle: { fontSize: 18, marginBottom: 10, textAlign: 'center', color: '#555' },
  input: { borderWidth: 1, borderColor: '#ccc', padding: 12, marginBottom: 10, borderRadius: 8, fontSize: 14 },
  searchInput: { borderWidth: 1, borderColor: '#CCC', padding: 10, marginBottom: 15, borderRadius: 8, fontSize: 14, backgroundColor: '#f9f9f9' },
  buttonBlack: { backgroundColor: '#000', padding: 15, borderRadius: 8, alignItems: 'center', marginBottom: 10 },
  buttonOutline: { backgroundColor: '#FFF', padding: 15, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#000', marginTop: 10 },
  buttonTextWhite: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
  buttonTextBlack: { color: '#000', fontSize: 16, fontWeight: 'bold' },
  groupItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f0f0f0', padding: 15, borderRadius: 8, marginBottom: 10 },
  groupName: { fontSize: 16, fontWeight: 'bold', color: '#000' },
  groupDetails: { fontSize: 12, color: '#666', marginTop: 2 },
  deleteBtn: { backgroundColor: '#FF3B30', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 6 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  backBtnText: { fontSize: 16, color: '#000', fontWeight: 'bold' },
  groupTitle: { fontSize: 20, fontWeight: '900', color: '#000' },
});